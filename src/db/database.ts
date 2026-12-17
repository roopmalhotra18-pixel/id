import crypto from 'crypto';
import fs from 'fs';
import { DatabaseSync } from 'node:sqlite';
import os from 'os';
import path from 'path';
import {
  createDefaultTemplate,
  createSeedBatches,
  isAuthorizedOwnerEmail,
  OWNER_EMAIL,
  OWNER_NAME,
  SUPPORT_PHONE,
  TRIAL_DURATION_MS,
} from '../defaults';
import {
  AdminUserSummary,
  AuthUser,
  CardTemplateConfig,
  CustomerRecord,
  FormFieldsConfig,
  PaymentTransactionRecord,
  PaymentTransactionStatus,
  PlatformPublicStatus,
  PlatformSettings,
  RestoreBackupSummary,
  SchoolBatch,
  StudentRecord,
  SubscriptionPlanId,
  SubscriptionRequestRecord,
  SubscriptionRequestStatus,
  SubscriptionStatus,
  SupportCategory,
  SupportSource,
  SupportTicket,
  SupportTicketStatus,
  UserBackupPayload,
  UserRole,
  UserStatus,
} from '../types';
import { flushCloudSync, initCloudSync, refreshCloudSync, scheduleCloudSync } from './cloudSync';

const envDbUrl = (process.env.DATABASE_URL || '').trim();
const envDataDir = (process.env.DATA_DIR || '').trim();
const isServerlessRuntime = Boolean(
  process.env.NETLIFY ||
    process.env.AWS_LAMBDA_FUNCTION_NAME ||
    process.env.VERCEL ||
    process.env.LAMBDA_TASK_ROOT
);
const fileDbPath = envDbUrl.startsWith('file:')
  ? path.resolve(envDbUrl.slice(5) || path.resolve(process.cwd(), 'data', 'cardcraft.db'))
  : '';
const DATA_DIR = fileDbPath
  ? path.dirname(fileDbPath)
  : envDataDir
    ? path.resolve(envDataDir)
    : isServerlessRuntime
      ? path.resolve(os.tmpdir(), 'cardcraft-data')
      : path.resolve(process.cwd(), 'data');
const DB_FILE = fileDbPath || path.resolve(DATA_DIR, 'cardcraft.db');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

export const sqlite = new DatabaseSync(DB_FILE);
sqlite.exec('PRAGMA journal_mode = WAL;');
sqlite.exec('PRAGMA foreign_keys = ON;');

let initPersistencePromise: Promise<void> | null = null;

export async function initDatabasePersistence(): Promise<void> {
  if (!initPersistencePromise) {
    initPersistencePromise = initCloudSync(sqlite).then(() => undefined);
  }
  await initPersistencePromise;
}

export async function flushDatabasePersistence(): Promise<void> {
  await flushCloudSync();
}

export async function refreshDatabasePersistence(): Promise<void> {
  await refreshCloudSync();
}

sqlite.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    business_name TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    status TEXT NOT NULL DEFAULT 'active',
    plan_id TEXT NOT NULL DEFAULT 'free',
    plan_status TEXT NOT NULL DEFAULT 'active',
    plan_expires_at TEXT NOT NULL DEFAULT '',
    trial_ends_at TEXT NOT NULL DEFAULT '',
    last_backup_at TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS subscription_requests (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    requested_plan TEXT NOT NULL,
    amount_inr INTEGER NOT NULL,
    payment_reference TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_sub_requests_user_id ON subscription_requests(user_id);

  CREATE TABLE IF NOT EXISTS sessions (
    sid TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL,
    revoked_at TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS platform_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS customers (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    company TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_customers_user_id ON customers(user_id);

  DROP TABLE IF EXISTS orders;
  DROP TABLE IF EXISTS inventory_items;
  DROP TABLE IF EXISTS caf_staff;

  CREATE TABLE IF NOT EXISTS school_batches (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    school_name TEXT NOT NULL,
    batch_name TEXT NOT NULL,
    academic_year TEXT NOT NULL,
    share_token TEXT NOT NULL UNIQUE,
    form_paused INTEGER NOT NULL DEFAULT 0,
    teacher_instructions TEXT NOT NULL,
    form_fields_json TEXT NOT NULL,
    template_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_batches_user_id ON school_batches(user_id);

  CREATE TABLE IF NOT EXISTS batch_students (
    id TEXT PRIMARY KEY,
    batch_id TEXT NOT NULL REFERENCES school_batches(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL,
    class_name TEXT NOT NULL,
    roll_number TEXT NOT NULL,
    father_name TEXT NOT NULL DEFAULT '',
    mother_name TEXT NOT NULL DEFAULT '',
    dob TEXT NOT NULL DEFAULT '',
    blood_group TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    photo_url TEXT NOT NULL DEFAULT '',
    submitted_by TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_batch_students_batch_user ON batch_students(batch_id, user_id);

  CREATE TABLE IF NOT EXISTS support_tickets (
    id TEXT PRIMARY KEY,
    ticket_code TEXT NOT NULL,
    user_id TEXT,
    source TEXT NOT NULL,
    school_name TEXT NOT NULL,
    requester_name TEXT NOT NULL,
    phone_or_email TEXT NOT NULL,
    category TEXT NOT NULL,
    subject TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    studio_note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_support_user_id ON support_tickets(user_id);

  CREATE TABLE IF NOT EXISTS payment_transactions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    plan_id TEXT NOT NULL,
    provider TEXT NOT NULL DEFAULT 'razorpay',
    razorpay_order_id TEXT NOT NULL UNIQUE,
    razorpay_payment_id TEXT NOT NULL DEFAULT '',
    razorpay_signature TEXT NOT NULL DEFAULT '',
    amount_cents INTEGER NOT NULL,
    currency TEXT NOT NULL DEFAULT 'USD',
    status TEXT NOT NULL DEFAULT 'created',
    verified_via TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_payment_tx_user_id ON payment_transactions(user_id);
  CREATE INDEX IF NOT EXISTS idx_payment_tx_order_id ON payment_transactions(razorpay_order_id);
`);

// Safe schema migration for pre-existing users tables
const userColumns = sqlite.prepare('PRAGMA table_info(users)').all() as { name: string }[];
const userColNames = new Set(userColumns.map((c) => c.name));
if (!userColNames.has('plan_id')) {
  sqlite.exec("ALTER TABLE users ADD COLUMN plan_id TEXT NOT NULL DEFAULT 'free'");
}
if (!userColNames.has('plan_status')) {
  sqlite.exec("ALTER TABLE users ADD COLUMN plan_status TEXT NOT NULL DEFAULT 'active'");
}
if (!userColNames.has('plan_expires_at')) {
  sqlite.exec("ALTER TABLE users ADD COLUMN plan_expires_at TEXT NOT NULL DEFAULT ''");
}
if (!userColNames.has('trial_ends_at')) {
  sqlite.exec("ALTER TABLE users ADD COLUMN trial_ends_at TEXT NOT NULL DEFAULT ''");
}
if (!userColNames.has('last_backup_at')) {
  sqlite.exec("ALTER TABLE users ADD COLUMN last_backup_at TEXT NOT NULL DEFAULT ''");
}

function initDefaultSettings(): void {
  const defaults: Record<string, string> = {
    allowPublicSignup: 'true',
    supportPhone: SUPPORT_PHONE,
    platformNotice: '',
  };
  const stmt = sqlite.prepare(
    'INSERT OR IGNORE INTO platform_settings (key, value) VALUES (?, ?)'
  );
  for (const [k, v] of Object.entries(defaults)) {
    stmt.run(k, v);
  }
}
initDefaultSettings();

// Enforce strict site-owner lock: strip super_admin role from any non-owner account
sqlite
  .prepare("UPDATE users SET role = 'user', updated_at = ? WHERE role = 'super_admin' AND LOWER(email) != ?")
  .run(new Date().toISOString(), OWNER_EMAIL);

export function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

export function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function normalizePlanId(raw: unknown): SubscriptionPlanId {
  if (raw === 'monthly' || raw === 'yearly') return raw;
  return 'free';
}

function normalizePlanStatus(raw: unknown): SubscriptionStatus {
  if (raw === 'pending_upgrade' || raw === 'expired') return raw;
  return 'active';
}

function mapUserRow(row: Record<string, unknown>): AuthUser {
  const email = String(row.email || '');
  const role: UserRole =
    row.role === 'super_admin' && isAuthorizedOwnerEmail(email) ? 'super_admin' : 'user';
  const planId = normalizePlanId(row.plan_id);
  const createdAt = String(row.created_at);
  const createdMs = Date.parse(createdAt) || Date.now();
  const trialEndsAt =
    String(row.trial_ends_at || '') ||
    (role === 'user' ? new Date(createdMs + TRIAL_DURATION_MS).toISOString() : '');
  const rawPlanExpires = String(row.plan_expires_at || '');
  const planExpiresAt = rawPlanExpires || (planId === 'free' ? trialEndsAt : '');
  let planStatus = normalizePlanStatus(row.plan_status);

  if (role === 'user' && planStatus !== 'pending_upgrade') {
    if (planId === 'free') {
      const trialEndMs = Date.parse(trialEndsAt);
      if (!Number.isNaN(trialEndMs) && Date.now() >= trialEndMs) {
        planStatus = 'expired';
      }
    } else if (planExpiresAt) {
      const paidEndMs = Date.parse(planExpiresAt);
      if (!Number.isNaN(paidEndMs) && Date.now() >= paidEndMs) {
        planStatus = 'expired';
      }
    }
  }

  return {
    id: String(row.id),
    email: String(row.email),
    fullName: String(row.full_name),
    businessName: String(row.business_name),
    role,
    status: (row.status === 'suspended' ? 'suspended' : 'active') as UserStatus,
    planId,
    planStatus,
    planExpiresAt,
    trialEndsAt,
    lastBackupAt: String(row.last_backup_at || ''),
    createdAt,
  };
}

export function getOrCreatePersistentSessionSecret(): string {
  const fromEnv = (process.env.SESSION_SECRET || '').trim();
  if (fromEnv) return fromEnv;
  const existing = sqlite
    .prepare("SELECT value FROM platform_settings WHERE key = 'internalSessionSecret' LIMIT 1")
    .get() as { value: string } | undefined;
  if (existing?.value) {
    return existing.value;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  sqlite
    .prepare('INSERT OR IGNORE INTO platform_settings (key, value) VALUES (?, ?)')
    .run('internalSessionSecret', generated);
  scheduleCloudSync();
  const saved = sqlite
    .prepare("SELECT value FROM platform_settings WHERE key = 'internalSessionSecret' LIMIT 1")
    .get() as { value: string } | undefined;
  return saved?.value || generated;
}

export function getPlatformSettings(): PlatformSettings {
  const rows = sqlite
    .prepare('SELECT key, value FROM platform_settings')
    .all() as { key: string; value: string }[];
  const map = new Map(rows.map((r) => [r.key, r.value]));
  return {
    allowPublicSignup: map.get('allowPublicSignup') !== 'false',
    supportPhone: map.get('supportPhone') || SUPPORT_PHONE,
    platformNotice: map.get('platformNotice') || '',
  };
}

export function updatePlatformSettings(patch: Partial<PlatformSettings>): PlatformSettings {
  const upsert = sqlite.prepare(
    'INSERT INTO platform_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  );
  if (typeof patch.allowPublicSignup === 'boolean') {
    upsert.run('allowPublicSignup', patch.allowPublicSignup ? 'true' : 'false');
  }
  if (typeof patch.supportPhone === 'string' && patch.supportPhone.trim()) {
    upsert.run('supportPhone', patch.supportPhone.trim().slice(0, 24));
  }
  if (typeof patch.platformNotice === 'string') {
    upsert.run('platformNotice', patch.platformNotice.trim().slice(0, 240));
  }
  scheduleCloudSync();
  return getPlatformSettings();
}

export function hasSuperAdminAccount(): boolean {
  const envPass = (process.env.SUPER_ADMIN_PASSCODE || '').trim();
  if (envPass.length > 0) return true;
  const row = sqlite
    .prepare("SELECT id FROM users WHERE role = 'super_admin' AND LOWER(email) = ? LIMIT 1")
    .get(OWNER_EMAIL) as { id: string } | undefined;
  return Boolean(row);
}

export function hasUserAccounts(): boolean {
  const row = sqlite
    .prepare('SELECT id FROM users LIMIT 1')
    .get() as { id: string } | undefined;
  return Boolean(row);
}

export function getPublicPlatformStatus(): PlatformPublicStatus {
  const settings = getPlatformSettings();
  const hasEnvSuperAdmin = Boolean((process.env.SUPER_ADMIN_PASSCODE || '').trim());
  return {
    allowPublicSignup: settings.allowPublicSignup,
    hasSuperAdmin: hasSuperAdminAccount(),
    hasEnvSuperAdmin,
    hasUsers: hasUserAccounts(),
    supportPhone: settings.supportPhone,
    platformNotice: settings.platformNotice,
  };
}

export function getUserByEmail(email: string): (AuthUser & { passwordSalt: string; passwordHash: string }) | null {
  const row = sqlite
    .prepare('SELECT * FROM users WHERE email = ? LIMIT 1')
    .get(email.toLowerCase()) as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    ...mapUserRow(row),
    passwordSalt: String(row.password_salt),
    passwordHash: String(row.password_hash),
  };
}

export function getUserById(userId: string): AuthUser | null {
  const row = sqlite
    .prepare('SELECT * FROM users WHERE id = ? LIMIT 1')
    .get(userId) as Record<string, unknown> | undefined;
  if (!row) return null;
  return mapUserRow(row);
}

export function createUserAccount(input: {
  email: string;
  fullName: string;
  businessName: string;
  password: string;
  role: UserRole;
}): AuthUser {
  const nowDate = new Date();
  const now = nowDate.toISOString();
  const trialEndsAt =
    input.role === 'user' ? new Date(nowDate.getTime() + TRIAL_DURATION_MS).toISOString() : '';
  const id = `usr_${crypto.randomUUID()}`;
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPassword(input.password, salt);
  sqlite
    .prepare(
      `INSERT INTO users (id, email, full_name, business_name, password_salt, password_hash, role, status, plan_id, plan_status, plan_expires_at, trial_ends_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'active', 'free', 'active', ?, ?, ?, ?)`
    )
    .run(
      id,
      input.email.toLowerCase(),
      input.fullName,
      input.businessName,
      salt,
      hash,
      input.role,
      trialEndsAt,
      trialEndsAt,
      now,
      now
    );

  // Initialize an isolated starter batch for standard SaaS users
  if (input.role === 'user') {
    const seed = createSeedBatches()[0];
    const slug = input.businessName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 18);
    const shareToken = `${slug || 'org'}-${crypto.randomBytes(5).toString('hex')}`;
    const batchId = `batch_${crypto.randomBytes(6).toString('hex')}`;
    const template = createDefaultTemplate(input.businessName);
    sqlite
      .prepare(
        `INSERT INTO school_batches (id, user_id, school_name, batch_name, academic_year, share_token, form_paused, teacher_instructions, form_fields_json, template_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`
      )
      .run(
        batchId,
        id,
        input.businessName,
        'Starter ID Card Batch',
        seed.academicYear,
        shareToken,
        seed.teacherInstructions,
        JSON.stringify(seed.formFields),
        JSON.stringify(template),
        now,
        now
      );
  }

  scheduleCloudSync();
  return getUserById(id)!;
}

export function ensureEnvSuperAdmin(email: string, password: string): AuthUser {
  if (!isAuthorizedOwnerEmail(email)) {
    throw new Error(`Owner Admin Console access is restricted exclusively to ${OWNER_EMAIL}.`);
  }
  const normalizedOwnerEmail = OWNER_EMAIL;
  const existing = getUserByEmail(normalizedOwnerEmail);
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPassword(password, salt);
  const now = new Date().toISOString();
  if (existing) {
    sqlite
      .prepare(
        "UPDATE users SET role = 'super_admin', full_name = ?, status = 'active', password_salt = ?, password_hash = ?, updated_at = ? WHERE id = ?"
      )
      .run(OWNER_NAME, salt, hash, now, existing.id);
    scheduleCloudSync();
    return getUserById(existing.id)!;
  }
  return createUserAccount({
    email: normalizedOwnerEmail,
    fullName: OWNER_NAME,
    businessName: 'CardCraft Platform Admin',
    password,
    role: 'super_admin',
  });
}

export function promoteOwnerUserToSuperAdmin(userId: string): AuthUser | null {
  const now = new Date().toISOString();
  sqlite
    .prepare(
      "UPDATE users SET role = 'super_admin', full_name = ?, status = 'active', updated_at = ? WHERE id = ? AND LOWER(email) = ?"
    )
    .run(OWNER_NAME, now, userId, OWNER_EMAIL);
  scheduleCloudSync();
  return getUserById(userId);
}

// --- Session Store (Enables Instant Server-Side Logout Revocation) ---
export function createSessionRecord(userId: string, ttlMs: number): { sid: string; expiresAt: number } {
  const sid = crypto.randomBytes(16).toString('hex');
  const expiresAt = Date.now() + ttlMs;
  sqlite
    .prepare('INSERT INTO sessions (sid, user_id, expires_at, revoked_at, created_at) VALUES (?, ?, ?, NULL, ?)')
    .run(sid, userId, expiresAt, new Date().toISOString());
  scheduleCloudSync();
  return { sid, expiresAt };
}

export function isSessionActive(sid: string, userId: string): boolean {
  const row = sqlite
    .prepare(
      'SELECT sid, expires_at, revoked_at FROM sessions WHERE sid = ? AND user_id = ? LIMIT 1'
    )
    .get(sid, userId) as { sid: string; expires_at: number; revoked_at: string | null } | undefined;
  if (!row) return false;
  if (row.revoked_at !== null) return false;
  if (Date.now() > Number(row.expires_at)) return false;
  return true;
}

export function revokeSession(sid: string): void {
  sqlite
    .prepare('UPDATE sessions SET revoked_at = ? WHERE sid = ?')
    .run(new Date().toISOString(), sid);
  scheduleCloudSync();
}

// --- Tenant-Scoped Helpers (Row-Level Security Enforced via Mandatory user_id Scoping) ---
export function forTenant(userId: string) {
  if (!userId || !userId.startsWith('usr_')) {
    throw new Error('Invalid authenticated tenant user_id');
  }

  return {
    // 1. CUSTOMERS
    listCustomers(): CustomerRecord[] {
      const rows = sqlite
        .prepare('SELECT * FROM customers WHERE user_id = ? ORDER BY updated_at DESC')
        .all(userId) as Record<string, unknown>[];
      return rows.map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        fullName: String(r.full_name),
        email: String(r.email),
        phone: String(r.phone),
        company: String(r.company),
        address: String(r.address),
        notes: String(r.notes),
        status: r.status === 'inactive' ? 'inactive' : 'active',
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      }));
    },
    getCustomer(id: string): CustomerRecord | null {
      const r = sqlite
        .prepare('SELECT * FROM customers WHERE id = ? AND user_id = ? LIMIT 1')
        .get(id, userId) as Record<string, unknown> | undefined;
      if (!r) return null;
      return {
        id: String(r.id),
        userId: String(r.user_id),
        fullName: String(r.full_name),
        email: String(r.email),
        phone: String(r.phone),
        company: String(r.company),
        address: String(r.address),
        notes: String(r.notes),
        status: r.status === 'inactive' ? 'inactive' : 'active',
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      };
    },
    createCustomer(input: Omit<CustomerRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>): CustomerRecord {
      const id = `cus_${crypto.randomBytes(6).toString('hex')}`;
      const now = new Date().toISOString();
      sqlite
        .prepare(
          `INSERT INTO customers (id, user_id, full_name, email, phone, company, address, notes, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          userId,
          input.fullName,
          input.email,
          input.phone,
          input.company,
          input.address,
          input.notes,
          input.status,
          now,
          now
        );
      scheduleCloudSync();
      return this.getCustomer(id)!;
    },
    updateCustomer(id: string, input: Omit<CustomerRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>): CustomerRecord | null {
      const now = new Date().toISOString();
      const info = sqlite
        .prepare(
          `UPDATE customers
           SET full_name = ?, email = ?, phone = ?, company = ?, address = ?, notes = ?, status = ?, updated_at = ?
           WHERE id = ? AND user_id = ?`
        )
        .run(
          input.fullName,
          input.email,
          input.phone,
          input.company,
          input.address,
          input.notes,
          input.status,
          now,
          id,
          userId
        );
      if (info.changes === 0) return null;
      scheduleCloudSync();
      return this.getCustomer(id);
    },
    deleteCustomer(id: string): boolean {
      const info = sqlite
        .prepare('DELETE FROM customers WHERE id = ? AND user_id = ?')
        .run(id, userId);
      if (info.changes > 0) scheduleCloudSync();
      return info.changes > 0;
    },

    // 2. ID CARD BATCHES & STUDENTS (Preserved Studio Feature, Strictly Per-User)
    listBatches(): SchoolBatch[] {
      const rows = sqlite
        .prepare('SELECT * FROM school_batches WHERE user_id = ? ORDER BY updated_at DESC')
        .all(userId) as Record<string, unknown>[];
      return rows.map((r) => this.hydrateBatchRow(r));
    },
    getBatch(batchId: string): SchoolBatch | null {
      const r = sqlite
        .prepare('SELECT * FROM school_batches WHERE id = ? AND user_id = ? LIMIT 1')
        .get(batchId, userId) as Record<string, unknown> | undefined;
      if (!r) return null;
      return this.hydrateBatchRow(r);
    },
    hydrateBatchRow(r: Record<string, unknown>): SchoolBatch {
      const batchId = String(r.id);
      const schoolName = String(r.school_name);
      const def = createDefaultTemplate(schoolName);
      let formFields: FormFieldsConfig = {
        requirePhoto: false,
        showFamilyNames: true,
        showDob: true,
        showBloodGroup: true,
        showPhone: true,
        showAddress: true,
      };
      try {
        formFields = { ...formFields, ...JSON.parse(String(r.form_fields_json)) };
      } catch {
        // fallback defaults
      }
      let template: CardTemplateConfig = def;
      try {
        const parsedTpl = JSON.parse(String(r.template_json)) as CardTemplateConfig;
        template = {
          ...def,
          ...parsedTpl,
          header: { ...def.header, ...(parsedTpl.header || {}) },
          footer: { ...def.footer, ...(parsedTpl.footer || {}) },
          background: { ...def.background, ...(parsedTpl.background || {}) },
          copyright: { ...def.copyright, ...(parsedTpl.copyright || {}) },
          photo: { ...def.photo, ...(parsedTpl.photo || {}) },
          qrCode: { ...def.qrCode, ...(parsedTpl.qrCode || {}) },
          fieldLabels: { ...def.fieldLabels, ...(parsedTpl.fieldLabels || {}) },
          elements: { ...def.elements, ...(parsedTpl.elements || {}) },
        };
      } catch {
        // fallback defaults
      }

      const studentsRows = sqlite
        .prepare('SELECT * FROM batch_students WHERE batch_id = ? AND user_id = ? ORDER BY updated_at DESC')
        .all(batchId, userId) as Record<string, unknown>[];

      const students: StudentRecord[] = studentsRows.map((s) => ({
        id: String(s.id),
        fullName: String(s.full_name),
        className: String(s.class_name),
        rollNumber: String(s.roll_number),
        fatherName: String(s.father_name),
        motherName: String(s.mother_name),
        dob: String(s.dob),
        bloodGroup: String(s.blood_group),
        phone: String(s.phone),
        address: String(s.address),
        photoUrl: String(s.photo_url),
        submittedBy: String(s.submitted_by),
        updatedAt: String(s.updated_at),
      }));

      return {
        id: batchId,
        schoolName,
        batchName: String(r.batch_name),
        academicYear: String(r.academic_year),
        shareToken: String(r.share_token),
        formPaused: Number(r.form_paused) === 1,
        teacherInstructions: String(r.teacher_instructions),
        formFields,
        template,
        students,
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      };
    },
    createBatch(input: {
      schoolName: string;
      batchName: string;
      academicYear: string;
      teacherInstructions: string;
    }): SchoolBatch {
      const now = new Date().toISOString();
      const id = `batch_${crypto.randomBytes(6).toString('hex')}`;
      const slug = input.schoolName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 20);
      const shareToken = `${slug || 'school'}-${crypto.randomBytes(5).toString('hex')}`;
      const formFields: FormFieldsConfig = {
        requirePhoto: false,
        showFamilyNames: true,
        showDob: true,
        showBloodGroup: true,
        showPhone: true,
        showAddress: true,
      };
      const template = createDefaultTemplate(input.schoolName);

      sqlite
        .prepare(
          `INSERT INTO school_batches (id, user_id, school_name, batch_name, academic_year, share_token, form_paused, teacher_instructions, form_fields_json, template_json, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          userId,
          input.schoolName,
          input.batchName,
          input.academicYear,
          shareToken,
          input.teacherInstructions,
          JSON.stringify(formFields),
          JSON.stringify(template),
          now,
          now
        );
      scheduleCloudSync();
      return this.getBatch(id)!;
    },
    updateBatch(batchId: string, next: SchoolBatch): SchoolBatch | null {
      const info = sqlite
        .prepare(
          `UPDATE school_batches
           SET school_name = ?, batch_name = ?, academic_year = ?, share_token = ?, form_paused = ?, teacher_instructions = ?, form_fields_json = ?, template_json = ?, updated_at = ?
           WHERE id = ? AND user_id = ?`
        )
        .run(
          next.schoolName,
          next.batchName,
          next.academicYear,
          next.shareToken,
          next.formPaused ? 1 : 0,
          next.teacherInstructions,
          JSON.stringify(next.formFields),
          JSON.stringify(next.template),
          next.updatedAt,
          batchId,
          userId
        );
      if (info.changes === 0) return null;
      scheduleCloudSync();
      return this.getBatch(batchId);
    },
    deleteBatch(batchId: string): boolean {
      const info = sqlite
        .prepare('DELETE FROM school_batches WHERE id = ? AND user_id = ?')
        .run(batchId, userId);
      if (info.changes > 0) scheduleCloudSync();
      return info.changes > 0;
    },
    addBatchStudent(batchId: string, data: Omit<StudentRecord, 'id' | 'updatedAt'>): StudentRecord | null {
      const batch = this.getBatch(batchId);
      if (!batch) return null;
      const id = `stu_${crypto.randomBytes(6).toString('hex')}`;
      const now = new Date().toISOString();
      sqlite
        .prepare(
          `INSERT INTO batch_students (id, batch_id, user_id, full_name, class_name, roll_number, father_name, mother_name, dob, blood_group, phone, address, photo_url, submitted_by, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          batchId,
          userId,
          data.fullName,
          data.className,
          data.rollNumber,
          data.fatherName,
          data.motherName,
          data.dob,
          data.bloodGroup,
          data.phone,
          data.address,
          data.photoUrl,
          data.submittedBy,
          now
        );
      sqlite
        .prepare('UPDATE school_batches SET updated_at = ? WHERE id = ? AND user_id = ?')
        .run(now, batchId, userId);
      scheduleCloudSync();
      return { id, ...data, updatedAt: now };
    },
    updateBatchStudent(batchId: string, studentId: string, data: Omit<StudentRecord, 'id' | 'updatedAt'>): StudentRecord | null {
      const now = new Date().toISOString();
      const info = sqlite
        .prepare(
          `UPDATE batch_students
           SET full_name = ?, class_name = ?, roll_number = ?, father_name = ?, mother_name = ?, dob = ?, blood_group = ?, phone = ?, address = ?, photo_url = ?, submitted_by = ?, updated_at = ?
           WHERE id = ? AND batch_id = ? AND user_id = ?`
        )
        .run(
          data.fullName,
          data.className,
          data.rollNumber,
          data.fatherName,
          data.motherName,
          data.dob,
          data.bloodGroup,
          data.phone,
          data.address,
          data.photoUrl,
          data.submittedBy,
          now,
          studentId,
          batchId,
          userId
        );
      if (info.changes === 0) return null;
      sqlite
        .prepare('UPDATE school_batches SET updated_at = ? WHERE id = ? AND user_id = ?')
        .run(now, batchId, userId);
      scheduleCloudSync();
      return { id: studentId, ...data, updatedAt: now };
    },
    deleteBatchStudent(batchId: string, studentId: string): boolean {
      const info = sqlite
        .prepare('DELETE FROM batch_students WHERE id = ? AND batch_id = ? AND user_id = ?')
        .run(studentId, batchId, userId);
      if (info.changes > 0) scheduleCloudSync();
      return info.changes > 0;
    },

    // 6. USER-SCOPED SUPPORT TICKETS
    listSupportTickets(): SupportTicket[] {
      const rows = sqlite
        .prepare('SELECT * FROM support_tickets WHERE user_id = ? ORDER BY created_at DESC')
        .all(userId) as Record<string, unknown>[];
      return rows.map(mapTicketRow);
    },
    updateSupportTicket(
      ticketId: string,
      patch: { status?: SupportTicketStatus; studioNote?: string }
    ): SupportTicket | null {
      const existing = sqlite
        .prepare('SELECT * FROM support_tickets WHERE id = ? AND user_id = ? LIMIT 1')
        .get(ticketId, userId) as Record<string, unknown> | undefined;
      if (!existing) return null;
      const now = new Date().toISOString();
      const status = patch.status || String(existing.status);
      const note = patch.studioNote !== undefined ? patch.studioNote : String(existing.studio_note);
      sqlite
        .prepare(
          'UPDATE support_tickets SET status = ?, studio_note = ?, updated_at = ? WHERE id = ? AND user_id = ?'
        )
        .run(status, note, now, ticketId, userId);
      const updated = sqlite
        .prepare('SELECT * FROM support_tickets WHERE id = ? AND user_id = ? LIMIT 1')
        .get(ticketId, userId) as Record<string, unknown>;
      scheduleCloudSync();
      return mapTicketRow(updated);
    },
    deleteSupportTicket(ticketId: string): boolean {
      const info = sqlite
        .prepare('DELETE FROM support_tickets WHERE id = ? AND user_id = ?')
        .run(ticketId, userId);
      if (info.changes > 0) scheduleCloudSync();
      return info.changes > 0;
    },

    // 7. USER-SCOPED SUBSCRIPTION REQUESTS & PLAN ACTIVATION
    listSubscriptionRequests(): SubscriptionRequestRecord[] {
      const rows = sqlite
        .prepare(
          `SELECT sr.*, u.email AS user_email, u.full_name AS user_name, u.business_name
           FROM subscription_requests sr
           JOIN users u ON u.id = sr.user_id
           WHERE sr.user_id = ?
           ORDER BY sr.created_at DESC`
        )
        .all(userId) as Record<string, unknown>[];
      return rows.map(mapSubscriptionRequestRow);
    },
    createSubscriptionRequest(input: {
      requestedPlan: SubscriptionPlanId;
      amountUsd: number;
      paymentReference: string;
      notes: string;
    }): SubscriptionRequestRecord {
      const id = `sub_${crypto.randomBytes(6).toString('hex')}`;
      const now = new Date().toISOString();
      sqlite
        .prepare(
          `INSERT INTO subscription_requests (id, user_id, requested_plan, amount_inr, payment_reference, notes, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
        )
        .run(
          id,
          userId,
          input.requestedPlan,
          input.amountUsd,
          input.paymentReference,
          input.notes,
          now,
          now
        );
      sqlite
        .prepare("UPDATE users SET plan_status = 'pending_upgrade', updated_at = ? WHERE id = ?")
        .run(now, userId);
      const row = sqlite
        .prepare(
          `SELECT sr.*, u.email AS user_email, u.full_name AS user_name, u.business_name
           FROM subscription_requests sr
           JOIN users u ON u.id = sr.user_id
           WHERE sr.id = ? AND sr.user_id = ? LIMIT 1`
        )
        .get(id, userId) as Record<string, unknown>;
      scheduleCloudSync();
      return mapSubscriptionRequestRow(row);
    },
    activatePlanDirectly(planId: SubscriptionPlanId, durationDays?: number): AuthUser {
      const now = new Date();
      const existing = getUserById(userId);
      let expiresAt = existing?.trialEndsAt || '';
      let nextStatus: SubscriptionStatus = 'active';

      if (planId === 'monthly') {
        const d = new Date(now.getTime() + (durationDays || 30) * 86400000);
        expiresAt = d.toISOString();
      } else if (planId === 'yearly') {
        const d = new Date(now.getTime() + (durationDays || 365) * 86400000);
        expiresAt = d.toISOString();
      } else {
        const trialEndMs = expiresAt ? Date.parse(expiresAt) : 0;
        if (!trialEndMs || now.getTime() >= trialEndMs) {
          nextStatus = 'expired';
        }
      }

      sqlite
        .prepare(
          'UPDATE users SET plan_id = ?, plan_status = ?, plan_expires_at = ?, updated_at = ? WHERE id = ?'
        )
        .run(planId, nextStatus, expiresAt, now.toISOString(), userId);
      scheduleCloudSync();
      return getUserById(userId)!;
    },

    // 7B. USER-SCOPED RAZORPAY PAYMENT TRANSACTIONS
    listPaymentTransactions(): PaymentTransactionRecord[] {
      const rows = sqlite
        .prepare('SELECT * FROM payment_transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 50')
        .all(userId) as Record<string, unknown>[];
      return rows.map(mapPaymentTransactionRow);
    },
    createRazorpayOrderRecord(input: {
      planId: 'monthly' | 'yearly';
      razorpayOrderId: string;
      amountCents: number;
      currency: 'USD';
    }): PaymentTransactionRecord {
      const id = `pay_${crypto.randomBytes(6).toString('hex')}`;
      const now = new Date().toISOString();
      sqlite
        .prepare(
          `INSERT INTO payment_transactions (
            id, user_id, plan_id, provider, razorpay_order_id, razorpay_payment_id, razorpay_signature,
            amount_cents, currency, status, verified_via, created_at, updated_at
          ) VALUES (?, ?, ?, 'razorpay', ?, '', '', ?, ?, 'created', '', ?, ?)`
        )
        .run(
          id,
          userId,
          input.planId,
          input.razorpayOrderId,
          input.amountCents,
          input.currency,
          now,
          now
        );
      const row = sqlite
        .prepare('SELECT * FROM payment_transactions WHERE id = ? AND user_id = ? LIMIT 1')
        .get(id, userId) as Record<string, unknown>;
      scheduleCloudSync();
      return mapPaymentTransactionRow(row);
    },
    getPaymentTransactionByOrderId(orderId: string): PaymentTransactionRecord | null {
      const row = sqlite
        .prepare('SELECT * FROM payment_transactions WHERE razorpay_order_id = ? AND user_id = ? LIMIT 1')
        .get(orderId, userId) as Record<string, unknown> | undefined;
      if (!row) return null;
      return mapPaymentTransactionRow(row);
    },

    // 8. USER-SCOPED BACKUP & RESTORE
    exportBackup(user: AuthUser): { payload: UserBackupPayload; lastBackupAt: string } {
      const now = new Date().toISOString();
      const customers = this.listCustomers().map(({ userId: _uid, ...rest }) => rest);
      const batches = this.listBatches();
      sqlite
        .prepare('UPDATE users SET last_backup_at = ?, updated_at = ? WHERE id = ?')
        .run(now, now, userId);
      scheduleCloudSync();
      return {
        lastBackupAt: now,
        payload: {
          version: 1,
          app: 'CardCraft Studio',
          exportedAt: now,
          user: {
            fullName: user.fullName,
            businessName: user.businessName,
            email: user.email,
            planId: user.planId,
          },
          customers,
          batches,
        },
      };
    },

    restoreBackup(input: {
      mode: 'merge' | 'replace';
      customers: Omit<CustomerRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>[];
      batches: Array<{
        schoolName: string;
        batchName: string;
        academicYear: string;
        formPaused: boolean;
        teacherInstructions: string;
        formFields: FormFieldsConfig;
        template: CardTemplateConfig;
        students: Omit<StudentRecord, 'id' | 'updatedAt'>[];
      }>;
    }): RestoreBackupSummary {
      const now = new Date().toISOString();
      let customersRestored = 0;
      let batchesRestored = 0;
      let studentsRestored = 0;

      sqlite.exec('BEGIN IMMEDIATE;');
      try {
        if (input.mode === 'replace') {
          sqlite.prepare('DELETE FROM batch_students WHERE user_id = ?').run(userId);
          sqlite.prepare('DELETE FROM school_batches WHERE user_id = ?').run(userId);
          sqlite.prepare('DELETE FROM customers WHERE user_id = ?').run(userId);
        }

        const existingCustomers =
          input.mode === 'merge' ? this.listCustomers() : ([] as CustomerRecord[]);

        const insertCustomerStmt = sqlite.prepare(
          `INSERT INTO customers (id, user_id, full_name, email, phone, company, address, notes, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        const updateCustomerStmt = sqlite.prepare(
          `UPDATE customers
           SET full_name = ?, email = ?, phone = ?, company = ?, address = ?, notes = ?, status = ?, updated_at = ?
           WHERE id = ? AND user_id = ?`
        );

        for (const c of input.customers) {
          const match = existingCustomers.find(
            (ex) =>
              (c.email && ex.email && ex.email.toLowerCase() === c.email.toLowerCase()) ||
              (ex.fullName.toLowerCase() === c.fullName.toLowerCase() &&
                ex.phone === c.phone)
          );
          if (match) {
            updateCustomerStmt.run(
              c.fullName,
              c.email,
              c.phone,
              c.company,
              c.address,
              c.notes,
              c.status,
              now,
              match.id,
              userId
            );
          } else {
            const cusId = `cus_${crypto.randomBytes(6).toString('hex')}`;
            insertCustomerStmt.run(
              cusId,
              userId,
              c.fullName,
              c.email,
              c.phone,
              c.company,
              c.address,
              c.notes,
              c.status,
              now,
              now
            );
          }
          customersRestored++;
        }

        const insertBatchStmt = sqlite.prepare(
          `INSERT INTO school_batches (id, user_id, school_name, batch_name, academic_year, share_token, form_paused, teacher_instructions, form_fields_json, template_json, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        const insertStudentStmt = sqlite.prepare(
          `INSERT INTO batch_students (id, batch_id, user_id, full_name, class_name, roll_number, father_name, mother_name, dob, blood_group, phone, address, photo_url, submitted_by, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );

        for (const b of input.batches) {
          const batchId = `batch_${crypto.randomBytes(6).toString('hex')}`;
          const slug = b.schoolName
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 20);
          // Always regenerate a fresh, unique Teacher Intake Portal token under this user
          const shareToken = `${slug || 'school'}-${crypto.randomBytes(5).toString('hex')}`;
          insertBatchStmt.run(
            batchId,
            userId,
            b.schoolName,
            b.batchName,
            b.academicYear,
            shareToken,
            b.formPaused ? 1 : 0,
            b.teacherInstructions,
            JSON.stringify(b.formFields),
            JSON.stringify(b.template),
            now,
            now
          );
          batchesRestored++;

          for (const s of b.students) {
            const stuId = `stu_${crypto.randomBytes(6).toString('hex')}`;
            insertStudentStmt.run(
              stuId,
              batchId,
              userId,
              s.fullName,
              s.className,
              s.rollNumber,
              s.fatherName,
              s.motherName,
              s.dob,
              s.bloodGroup,
              s.phone,
              s.address,
              s.photoUrl,
              s.submittedBy,
              now
            );
            studentsRestored++;
          }
        }

        sqlite
          .prepare('UPDATE users SET last_backup_at = ?, updated_at = ? WHERE id = ?')
          .run(now, now, userId);
        sqlite.exec('COMMIT;');
      } catch (err) {
        sqlite.exec('ROLLBACK;');
        throw err;
      }

      scheduleCloudSync();
      return {
        mode: input.mode,
        batchesRestored,
        studentsRestored,
        customersRestored,
        lastBackupAt: now,
        batches: this.listBatches(),
        customers: this.listCustomers(),
      };
    },
  };
}

function mapSubscriptionRequestRow(r: Record<string, unknown>): SubscriptionRequestRecord {
  const statusRaw = String(r.status || 'pending');
  const status: SubscriptionRequestStatus =
    statusRaw === 'approved' || statusRaw === 'rejected' ? statusRaw : 'pending';
  return {
    id: String(r.id),
    userId: String(r.user_id),
    userEmail: String(r.user_email || ''),
    userName: String(r.user_name || ''),
    businessName: String(r.business_name || ''),
    requestedPlan: normalizePlanId(r.requested_plan),
    amountUsd: Number(r.amount_inr || 0),
    paymentReference: String(r.payment_reference || ''),
    notes: String(r.notes || ''),
    status,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function mapPaymentTransactionRow(r: Record<string, unknown>): PaymentTransactionRecord {
  const statusRaw = String(r.status || 'created');
  const status: PaymentTransactionStatus =
    statusRaw === 'captured' || statusRaw === 'failed' ? statusRaw : 'created';
  const viaRaw = String(r.verified_via || '');
  const verifiedVia: 'checkout' | 'webhook' | '' =
    viaRaw === 'checkout' || viaRaw === 'webhook' ? viaRaw : '';
  return {
    id: String(r.id),
    userId: String(r.user_id),
    planId: String(r.plan_id) === 'yearly' ? 'yearly' : 'monthly',
    provider: 'razorpay',
    razorpayOrderId: String(r.razorpay_order_id),
    razorpayPaymentId: String(r.razorpay_payment_id || ''),
    amountCents: Number(r.amount_cents || 0),
    currency: 'USD',
    status,
    verifiedVia,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function getPaymentTransactionByOrderIdGlobal(orderId: string): PaymentTransactionRecord | null {
  const row = sqlite
    .prepare('SELECT * FROM payment_transactions WHERE razorpay_order_id = ? LIMIT 1')
    .get(orderId) as Record<string, unknown> | undefined;
  if (!row) return null;
  return mapPaymentTransactionRow(row);
}

export function markRazorpayPaymentCapturedAndActivate(input: {
  orderId: string;
  userId?: string;
  paymentId: string;
  signature: string;
  verifiedVia: 'checkout' | 'webhook';
  expectedAmountCents?: number;
  expectedCurrency?: string;
}): {
  status: 'not_found' | 'amount_mismatch' | 'already_captured' | 'captured';
  transaction?: PaymentTransactionRecord;
  user?: AuthUser;
} {
  sqlite.exec('BEGIN IMMEDIATE;');
  try {
    const row = sqlite
      .prepare('SELECT * FROM payment_transactions WHERE razorpay_order_id = ? LIMIT 1')
      .get(input.orderId) as Record<string, unknown> | undefined;
    if (!row || (input.userId && String(row.user_id) !== input.userId)) {
      sqlite.exec('ROLLBACK;');
      return { status: 'not_found' };
    }

    if (
      input.expectedAmountCents !== undefined &&
      Number(row.amount_cents) !== input.expectedAmountCents
    ) {
      sqlite.exec('ROLLBACK;');
      return { status: 'amount_mismatch' };
    }

    if (
      input.expectedCurrency !== undefined &&
      String(row.currency).toUpperCase() !== input.expectedCurrency.toUpperCase()
    ) {
      sqlite.exec('ROLLBACK;');
      return { status: 'amount_mismatch' };
    }

    const ownerUserId = String(row.user_id);
    if (String(row.status) === 'captured') {
      sqlite.exec('COMMIT;');
      return {
        status: 'already_captured',
        transaction: mapPaymentTransactionRow(row),
        user: getUserById(ownerUserId) || undefined,
      };
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const planId: 'monthly' | 'yearly' = String(row.plan_id) === 'yearly' ? 'yearly' : 'monthly';
    const durationDays = planId === 'yearly' ? 365 : 30;

    const owner = getUserById(ownerUserId);
    const existingEndMs =
      owner && (owner.planId === 'monthly' || owner.planId === 'yearly') && owner.planExpiresAt
        ? Date.parse(owner.planExpiresAt)
        : 0;
    const baseMs =
      !Number.isNaN(existingEndMs) && existingEndMs > now.getTime()
        ? existingEndMs
        : now.getTime();
    const expiresAt = new Date(baseMs + durationDays * 86400000).toISOString();

    sqlite
      .prepare(
        `UPDATE payment_transactions
         SET status = 'captured', razorpay_payment_id = ?, razorpay_signature = ?, verified_via = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(input.paymentId, input.signature, input.verifiedVia, nowIso, String(row.id));

    sqlite
      .prepare(
        "UPDATE users SET plan_id = ?, plan_status = 'active', plan_expires_at = ?, updated_at = ? WHERE id = ?"
      )
      .run(planId, expiresAt, nowIso, ownerUserId);

    const updatedTxRow = sqlite
      .prepare('SELECT * FROM payment_transactions WHERE id = ? LIMIT 1')
      .get(String(row.id)) as Record<string, unknown>;

    sqlite.exec('COMMIT;');
    scheduleCloudSync();

    return {
      status: 'captured',
      transaction: mapPaymentTransactionRow(updatedTxRow),
      user: getUserById(ownerUserId) || undefined,
    };
  } catch (err) {
    sqlite.exec('ROLLBACK;');
    throw err;
  }
}

function mapTicketRow(r: Record<string, unknown>): SupportTicket {
  return {
    id: String(r.id),
    ticketCode: String(r.ticket_code),
    userId: r.user_id ? String(r.user_id) : undefined,
    source: (r.source as SupportSource) || 'studio',
    schoolName: String(r.school_name),
    requesterName: String(r.requester_name),
    phoneOrEmail: String(r.phone_or_email),
    category: (r.category as SupportCategory) || 'other',
    subject: String(r.subject),
    message: String(r.message),
    status: (r.status as SupportTicketStatus) || 'open',
    studioNote: String(r.studio_note),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

// --- Isolated Teacher Portal Lookup (By Unguessable shareToken Only) ---
export function findBatchOwnerByShareToken(shareToken: string): { batchId: string; userId: string } | null {
  const row = sqlite
    .prepare('SELECT id, user_id FROM school_batches WHERE share_token = ? LIMIT 1')
    .get(shareToken) as { id: string; user_id: string } | undefined;
  if (!row) return null;
  return { batchId: row.id, userId: row.user_id };
}

export function createSupportTicketRecord(input: {
  userId: string | null;
  source: SupportSource;
  schoolName: string;
  requesterName: string;
  phoneOrEmail: string;
  category: SupportCategory;
  subject: string;
  message: string;
}): SupportTicket {
  const now = new Date().toISOString();
  const id = `tkt_${crypto.randomBytes(6).toString('hex')}`;
  const ticketCode = `SUP-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  sqlite
    .prepare(
      `INSERT INTO support_tickets (id, ticket_code, user_id, source, school_name, requester_name, phone_or_email, category, subject, message, status, studio_note, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', '', ?, ?)`
    )
    .run(
      id,
      ticketCode,
      input.userId,
      input.source,
      input.schoolName,
      input.requesterName,
      input.phoneOrEmail,
      input.category,
      input.subject,
      input.message,
      now,
      now
    );
  const row = sqlite
    .prepare('SELECT * FROM support_tickets WHERE id = ? LIMIT 1')
    .get(id) as Record<string, unknown>;
  scheduleCloudSync();
  return mapTicketRow(row);
}

// --- Super Admin Repository (Strictly Protected by requireSuperAdmin Middleware) ---
export const adminDb = {
  listUsers(): AdminUserSummary[] {
    const rows = sqlite
      .prepare(
        `SELECT
           u.*,
           (SELECT COUNT(*) FROM customers c WHERE c.user_id = u.id) AS customer_count,
           (SELECT COUNT(*) FROM school_batches b WHERE b.user_id = u.id) AS batch_count
         FROM users u
         ORDER BY u.created_at DESC`
      )
      .all() as Record<string, unknown>[];
    return rows.map((r) => ({
      ...mapUserRow(r),
      customerCount: Number(r.customer_count || 0),
      batchCount: Number(r.batch_count || 0),
    }));
  },
  updateUserStatus(targetUserId: string, status: UserStatus): AuthUser | null {
    const target = getUserById(targetUserId);
    if (!target || target.role === 'super_admin') return null;
    sqlite
      .prepare('UPDATE users SET status = ?, updated_at = ? WHERE id = ?')
      .run(status, new Date().toISOString(), targetUserId);
    if (status === 'suspended') {
      sqlite
        .prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
        .run(new Date().toISOString(), targetUserId);
    }
    scheduleCloudSync();
    return getUserById(targetUserId);
  },
  deleteUser(targetUserId: string): boolean {
    const target = getUserById(targetUserId);
    if (!target || target.role === 'super_admin') return false;
    const info = sqlite
      .prepare("DELETE FROM users WHERE id = ? AND role != 'super_admin'")
      .run(targetUserId);
    if (info.changes > 0) scheduleCloudSync();
    return info.changes > 0;
  },
  listAllSupportTickets(): SupportTicket[] {
    const rows = sqlite
      .prepare('SELECT * FROM support_tickets ORDER BY created_at DESC LIMIT 200')
      .all() as Record<string, unknown>[];
    return rows.map(mapTicketRow);
  },
  updateSupportTicket(
    ticketId: string,
    patch: { status?: SupportTicketStatus; studioNote?: string }
  ): SupportTicket | null {
    const existing = sqlite
      .prepare('SELECT * FROM support_tickets WHERE id = ? LIMIT 1')
      .get(ticketId) as Record<string, unknown> | undefined;
    if (!existing) return null;
    const now = new Date().toISOString();
    const status = patch.status || String(existing.status);
    const note = patch.studioNote !== undefined ? patch.studioNote : String(existing.studio_note);
    sqlite
      .prepare('UPDATE support_tickets SET status = ?, studio_note = ?, updated_at = ? WHERE id = ?')
      .run(status, note, now, ticketId);
    const updated = sqlite
      .prepare('SELECT * FROM support_tickets WHERE id = ? LIMIT 1')
      .get(ticketId) as Record<string, unknown>;
    scheduleCloudSync();
    return mapTicketRow(updated);
  },
  deleteSupportTicket(ticketId: string): boolean {
    const info = sqlite.prepare('DELETE FROM support_tickets WHERE id = ?').run(ticketId);
    if (info.changes > 0) scheduleCloudSync();
    return info.changes > 0;
  },
  updateUserPlan(targetUserId: string, planId: SubscriptionPlanId): AuthUser | null {
    const target = getUserById(targetUserId);
    if (!target || target.role === 'super_admin') return null;
    const now = new Date();
    let expiresAt = target.trialEndsAt;
    let nextStatus: SubscriptionStatus = 'active';
    if (planId === 'monthly') {
      expiresAt = new Date(now.getTime() + 30 * 86400000).toISOString();
    } else if (planId === 'yearly') {
      expiresAt = new Date(now.getTime() + 365 * 86400000).toISOString();
    } else {
      const trialEndMs = expiresAt ? Date.parse(expiresAt) : 0;
      if (!trialEndMs || now.getTime() >= trialEndMs) {
        nextStatus = 'expired';
      }
    }
    sqlite
      .prepare(
        'UPDATE users SET plan_id = ?, plan_status = ?, plan_expires_at = ?, updated_at = ? WHERE id = ?'
      )
      .run(planId, nextStatus, expiresAt, now.toISOString(), targetUserId);
    scheduleCloudSync();
    return getUserById(targetUserId);
  },
  listAllSubscriptionRequests(): SubscriptionRequestRecord[] {
    const rows = sqlite
      .prepare(
        `SELECT sr.*, u.email AS user_email, u.full_name AS user_name, u.business_name
         FROM subscription_requests sr
         JOIN users u ON u.id = sr.user_id
         ORDER BY sr.created_at DESC LIMIT 200`
      )
      .all() as Record<string, unknown>[];
    return rows.map(mapSubscriptionRequestRow);
  },
  resolveSubscriptionRequest(
    requestId: string,
    action: 'approve' | 'reject'
  ): { request: SubscriptionRequestRecord; user: AuthUser | null } | null {
    const existing = sqlite
      .prepare(
        `SELECT sr.*, u.email AS user_email, u.full_name AS user_name, u.business_name
         FROM subscription_requests sr
         JOIN users u ON u.id = sr.user_id
         WHERE sr.id = ? LIMIT 1`
      )
      .get(requestId) as Record<string, unknown> | undefined;
    if (!existing) return null;
    const now = new Date();
    const nextStatus: SubscriptionRequestStatus = action === 'approve' ? 'approved' : 'rejected';
    sqlite
      .prepare('UPDATE subscription_requests SET status = ?, updated_at = ? WHERE id = ?')
      .run(nextStatus, now.toISOString(), requestId);

    const reqUserId = String(existing.user_id);
    const requestedPlan = normalizePlanId(existing.requested_plan);
    let updatedUser: AuthUser | null = getUserById(reqUserId);
    if (action === 'approve') {
      updatedUser = this.updateUserPlan(reqUserId, requestedPlan);
    } else {
      sqlite
        .prepare("UPDATE users SET plan_status = 'active', updated_at = ? WHERE id = ?")
        .run(now.toISOString(), reqUserId);
      updatedUser = getUserById(reqUserId);
    }

    const refreshed = sqlite
      .prepare(
        `SELECT sr.*, u.email AS user_email, u.full_name AS user_name, u.business_name
         FROM subscription_requests sr
         JOIN users u ON u.id = sr.user_id
         WHERE sr.id = ? LIMIT 1`
      )
      .get(requestId) as Record<string, unknown>;
    scheduleCloudSync();
    return { request: mapSubscriptionRequestRow(refreshed), user: updatedUser };
  },
};
