import crypto from 'crypto';
import fs from 'fs';
import { DatabaseSync } from 'node:sqlite';
import path from 'path';
import { createDefaultTemplate, createSeedBatches, SUPPORT_PHONE } from '../defaults';
import {
  AdminUserSummary,
  AuthUser,
  CardTemplateConfig,
  CustomerRecord,
  FormFieldsConfig,
  InventoryRecord,
  OrderRecord,
  OrderStatus,
  PlatformPublicStatus,
  PlatformSettings,
  SchoolBatch,
  StaffRecord,
  StudentRecord,
  SupportCategory,
  SupportSource,
  SupportTicket,
  SupportTicketStatus,
  UserRole,
  UserStatus,
} from '../types';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.resolve(DATA_DIR, 'cardcraft.db');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

export const sqlite = new DatabaseSync(DB_FILE);
sqlite.exec('PRAGMA journal_mode = WAL;');
sqlite.exec('PRAGMA foreign_keys = ON;');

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
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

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

  CREATE TABLE IF NOT EXISTS caf_staff (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL,
    role_title TEXT NOT NULL,
    department TEXT NOT NULL DEFAULT '',
    employee_code TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    shift TEXT NOT NULL DEFAULT 'full_day',
    status TEXT NOT NULL DEFAULT 'active',
    joined_date TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_caf_staff_user_id ON caf_staff(user_id);

  CREATE TABLE IF NOT EXISTS inventory_items (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    sku TEXT NOT NULL DEFAULT '',
    item_name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'General',
    quantity INTEGER NOT NULL DEFAULT 0,
    reorder_level INTEGER NOT NULL DEFAULT 10,
    unit_price REAL NOT NULL DEFAULT 0,
    supplier TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'in_stock',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_inventory_user_id ON inventory_items(user_id);

  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    order_number TEXT NOT NULL,
    customer_id TEXT NOT NULL DEFAULT '',
    customer_name TEXT NOT NULL,
    item_summary TEXT NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1,
    total_amount REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pending',
    due_date TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);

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
`);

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

export function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

export function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function mapUserRow(row: Record<string, unknown>): AuthUser {
  return {
    id: String(row.id),
    email: String(row.email),
    fullName: String(row.full_name),
    businessName: String(row.business_name),
    role: (row.role === 'super_admin' ? 'super_admin' : 'user') as UserRole,
    status: (row.status === 'suspended' ? 'suspended' : 'active') as UserStatus,
    createdAt: String(row.created_at),
  };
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
  return getPlatformSettings();
}

export function hasSuperAdminAccount(): boolean {
  const envPass = (process.env.SUPER_ADMIN_PASSCODE || '').trim();
  if (envPass.length > 0) return true;
  const row = sqlite
    .prepare("SELECT id FROM users WHERE role = 'super_admin' LIMIT 1")
    .get() as { id: string } | undefined;
  return Boolean(row);
}

export function getPublicPlatformStatus(): PlatformPublicStatus {
  const settings = getPlatformSettings();
  return {
    allowPublicSignup: settings.allowPublicSignup,
    hasSuperAdmin: hasSuperAdminAccount(),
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
  const now = new Date().toISOString();
  const id = `usr_${crypto.randomUUID()}`;
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPassword(input.password, salt);
  sqlite
    .prepare(
      `INSERT INTO users (id, email, full_name, business_name, password_salt, password_hash, role, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`
    )
    .run(
      id,
      input.email.toLowerCase(),
      input.fullName,
      input.businessName,
      salt,
      hash,
      input.role,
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

  return getUserById(id)!;
}

export function ensureEnvSuperAdmin(email: string, password: string): AuthUser {
  const existing = getUserByEmail(email);
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPassword(password, salt);
  const now = new Date().toISOString();
  if (existing) {
    sqlite
      .prepare(
        "UPDATE users SET role = 'super_admin', status = 'active', password_salt = ?, password_hash = ?, updated_at = ? WHERE id = ?"
      )
      .run(salt, hash, now, existing.id);
    return getUserById(existing.id)!;
  }
  return createUserAccount({
    email,
    fullName: 'Platform Owner',
    businessName: 'CardCraft Platform Admin',
    password,
    role: 'super_admin',
  });
}

// --- Session Store (Enables Instant Server-Side Logout Revocation) ---
export function createSessionRecord(userId: string, ttlMs: number): { sid: string; expiresAt: number } {
  const sid = crypto.randomBytes(16).toString('hex');
  const expiresAt = Date.now() + ttlMs;
  sqlite
    .prepare('INSERT INTO sessions (sid, user_id, expires_at, revoked_at, created_at) VALUES (?, ?, ?, NULL, ?)')
    .run(sid, userId, expiresAt, new Date().toISOString());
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
      return this.getCustomer(id);
    },
    deleteCustomer(id: string): boolean {
      const info = sqlite
        .prepare('DELETE FROM customers WHERE id = ? AND user_id = ?')
        .run(id, userId);
      return info.changes > 0;
    },

    // 2. CAF STAFF
    listStaff(): StaffRecord[] {
      const rows = sqlite
        .prepare('SELECT * FROM caf_staff WHERE user_id = ? ORDER BY updated_at DESC')
        .all(userId) as Record<string, unknown>[];
      return rows.map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        fullName: String(r.full_name),
        roleTitle: String(r.role_title),
        department: String(r.department),
        employeeCode: String(r.employee_code),
        phone: String(r.phone),
        email: String(r.email),
        shift: (r.shift === 'morning' || r.shift === 'evening' ? r.shift : 'full_day') as StaffRecord['shift'],
        status: (r.status === 'on_leave' || r.status === 'inactive' ? r.status : 'active') as StaffRecord['status'],
        joinedDate: String(r.joined_date),
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      }));
    },
    getStaff(id: string): StaffRecord | null {
      const r = sqlite
        .prepare('SELECT * FROM caf_staff WHERE id = ? AND user_id = ? LIMIT 1')
        .get(id, userId) as Record<string, unknown> | undefined;
      if (!r) return null;
      return {
        id: String(r.id),
        userId: String(r.user_id),
        fullName: String(r.full_name),
        roleTitle: String(r.role_title),
        department: String(r.department),
        employeeCode: String(r.employee_code),
        phone: String(r.phone),
        email: String(r.email),
        shift: (r.shift === 'morning' || r.shift === 'evening' ? r.shift : 'full_day') as StaffRecord['shift'],
        status: (r.status === 'on_leave' || r.status === 'inactive' ? r.status : 'active') as StaffRecord['status'],
        joinedDate: String(r.joined_date),
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      };
    },
    createStaff(input: Omit<StaffRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>): StaffRecord {
      const id = `stf_${crypto.randomBytes(6).toString('hex')}`;
      const now = new Date().toISOString();
      sqlite
        .prepare(
          `INSERT INTO caf_staff (id, user_id, full_name, role_title, department, employee_code, phone, email, shift, status, joined_date, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          userId,
          input.fullName,
          input.roleTitle,
          input.department,
          input.employeeCode,
          input.phone,
          input.email,
          input.shift,
          input.status,
          input.joinedDate,
          now,
          now
        );
      return this.getStaff(id)!;
    },
    updateStaff(id: string, input: Omit<StaffRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>): StaffRecord | null {
      const now = new Date().toISOString();
      const info = sqlite
        .prepare(
          `UPDATE caf_staff
           SET full_name = ?, role_title = ?, department = ?, employee_code = ?, phone = ?, email = ?, shift = ?, status = ?, joined_date = ?, updated_at = ?
           WHERE id = ? AND user_id = ?`
        )
        .run(
          input.fullName,
          input.roleTitle,
          input.department,
          input.employeeCode,
          input.phone,
          input.email,
          input.shift,
          input.status,
          input.joinedDate,
          now,
          id,
          userId
        );
      if (info.changes === 0) return null;
      return this.getStaff(id);
    },
    deleteStaff(id: string): boolean {
      const info = sqlite
        .prepare('DELETE FROM caf_staff WHERE id = ? AND user_id = ?')
        .run(id, userId);
      return info.changes > 0;
    },

    // 3. INVENTORY
    listInventory(): InventoryRecord[] {
      const rows = sqlite
        .prepare('SELECT * FROM inventory_items WHERE user_id = ? ORDER BY updated_at DESC')
        .all(userId) as Record<string, unknown>[];
      return rows.map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        sku: String(r.sku),
        itemName: String(r.item_name),
        category: String(r.category),
        quantity: Number(r.quantity),
        reorderLevel: Number(r.reorder_level),
        unitPrice: Number(r.unit_price),
        supplier: String(r.supplier),
        status: (r.status === 'low_stock' || r.status === 'out_of_stock' ? r.status : 'in_stock') as InventoryRecord['status'],
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      }));
    },
    getInventoryItem(id: string): InventoryRecord | null {
      const r = sqlite
        .prepare('SELECT * FROM inventory_items WHERE id = ? AND user_id = ? LIMIT 1')
        .get(id, userId) as Record<string, unknown> | undefined;
      if (!r) return null;
      return {
        id: String(r.id),
        userId: String(r.user_id),
        sku: String(r.sku),
        itemName: String(r.item_name),
        category: String(r.category),
        quantity: Number(r.quantity),
        reorderLevel: Number(r.reorder_level),
        unitPrice: Number(r.unit_price),
        supplier: String(r.supplier),
        status: (r.status === 'low_stock' || r.status === 'out_of_stock' ? r.status : 'in_stock') as InventoryRecord['status'],
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      };
    },
    createInventoryItem(input: Omit<InventoryRecord, 'id' | 'userId' | 'status' | 'createdAt' | 'updatedAt'>): InventoryRecord {
      const id = `inv_${crypto.randomBytes(6).toString('hex')}`;
      const now = new Date().toISOString();
      const status: InventoryRecord['status'] =
        input.quantity <= 0
          ? 'out_of_stock'
          : input.quantity <= input.reorderLevel
            ? 'low_stock'
            : 'in_stock';
      sqlite
        .prepare(
          `INSERT INTO inventory_items (id, user_id, sku, item_name, category, quantity, reorder_level, unit_price, supplier, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          userId,
          input.sku,
          input.itemName,
          input.category,
          input.quantity,
          input.reorderLevel,
          input.unitPrice,
          input.supplier,
          status,
          now,
          now
        );
      return this.getInventoryItem(id)!;
    },
    updateInventoryItem(id: string, input: Omit<InventoryRecord, 'id' | 'userId' | 'status' | 'createdAt' | 'updatedAt'>): InventoryRecord | null {
      const now = new Date().toISOString();
      const status: InventoryRecord['status'] =
        input.quantity <= 0
          ? 'out_of_stock'
          : input.quantity <= input.reorderLevel
            ? 'low_stock'
            : 'in_stock';
      const info = sqlite
        .prepare(
          `UPDATE inventory_items
           SET sku = ?, item_name = ?, category = ?, quantity = ?, reorder_level = ?, unit_price = ?, supplier = ?, status = ?, updated_at = ?
           WHERE id = ? AND user_id = ?`
        )
        .run(
          input.sku,
          input.itemName,
          input.category,
          input.quantity,
          input.reorderLevel,
          input.unitPrice,
          input.supplier,
          status,
          now,
          id,
          userId
        );
      if (info.changes === 0) return null;
      return this.getInventoryItem(id);
    },
    deleteInventoryItem(id: string): boolean {
      const info = sqlite
        .prepare('DELETE FROM inventory_items WHERE id = ? AND user_id = ?')
        .run(id, userId);
      return info.changes > 0;
    },

    // 4. ORDERS
    listOrders(): OrderRecord[] {
      const rows = sqlite
        .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY updated_at DESC')
        .all(userId) as Record<string, unknown>[];
      return rows.map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        orderNumber: String(r.order_number),
        customerId: String(r.customer_id),
        customerName: String(r.customer_name),
        itemSummary: String(r.item_summary),
        quantity: Number(r.quantity),
        totalAmount: Number(r.total_amount),
        status: (r.status === 'processing' || r.status === 'completed' || r.status === 'cancelled'
          ? r.status
          : 'pending') as OrderStatus,
        dueDate: String(r.due_date),
        notes: String(r.notes),
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      }));
    },
    getOrder(id: string): OrderRecord | null {
      const r = sqlite
        .prepare('SELECT * FROM orders WHERE id = ? AND user_id = ? LIMIT 1')
        .get(id, userId) as Record<string, unknown> | undefined;
      if (!r) return null;
      return {
        id: String(r.id),
        userId: String(r.user_id),
        orderNumber: String(r.order_number),
        customerId: String(r.customer_id),
        customerName: String(r.customer_name),
        itemSummary: String(r.item_summary),
        quantity: Number(r.quantity),
        totalAmount: Number(r.total_amount),
        status: (r.status === 'processing' || r.status === 'completed' || r.status === 'cancelled'
          ? r.status
          : 'pending') as OrderStatus,
        dueDate: String(r.due_date),
        notes: String(r.notes),
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      };
    },
    createOrder(input: Omit<OrderRecord, 'id' | 'userId' | 'orderNumber' | 'createdAt' | 'updatedAt'>): OrderRecord {
      const id = `ord_${crypto.randomBytes(6).toString('hex')}`;
      const orderNumber = `ORD-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      const now = new Date().toISOString();
      // If customerId was provided, ensure it belongs to the same tenant userId
      let safeCustomerId = '';
      if (input.customerId) {
        const ownedCustomer = this.getCustomer(input.customerId);
        if (ownedCustomer) {
          safeCustomerId = ownedCustomer.id;
        }
      }
      sqlite
        .prepare(
          `INSERT INTO orders (id, user_id, order_number, customer_id, customer_name, item_summary, quantity, total_amount, status, due_date, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          userId,
          orderNumber,
          safeCustomerId,
          input.customerName,
          input.itemSummary,
          input.quantity,
          input.totalAmount,
          input.status,
          input.dueDate,
          input.notes,
          now,
          now
        );
      return this.getOrder(id)!;
    },
    updateOrder(id: string, input: Omit<OrderRecord, 'id' | 'userId' | 'orderNumber' | 'createdAt' | 'updatedAt'>): OrderRecord | null {
      const now = new Date().toISOString();
      let safeCustomerId = '';
      if (input.customerId) {
        const ownedCustomer = this.getCustomer(input.customerId);
        if (ownedCustomer) {
          safeCustomerId = ownedCustomer.id;
        }
      }
      const info = sqlite
        .prepare(
          `UPDATE orders
           SET customer_id = ?, customer_name = ?, item_summary = ?, quantity = ?, total_amount = ?, status = ?, due_date = ?, notes = ?, updated_at = ?
           WHERE id = ? AND user_id = ?`
        )
        .run(
          safeCustomerId,
          input.customerName,
          input.itemSummary,
          input.quantity,
          input.totalAmount,
          input.status,
          input.dueDate,
          input.notes,
          now,
          id,
          userId
        );
      if (info.changes === 0) return null;
      return this.getOrder(id);
    },
    deleteOrder(id: string): boolean {
      const info = sqlite
        .prepare('DELETE FROM orders WHERE id = ? AND user_id = ?')
        .run(id, userId);
      return info.changes > 0;
    },

    // 5. ID CARD BATCHES & STUDENTS (Preserved Studio Feature, Strictly Per-User)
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
      return this.getBatch(batchId);
    },
    deleteBatch(batchId: string): boolean {
      const info = sqlite
        .prepare('DELETE FROM school_batches WHERE id = ? AND user_id = ?')
        .run(batchId, userId);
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
      return { id: studentId, ...data, updatedAt: now };
    },
    deleteBatchStudent(batchId: string, studentId: string): boolean {
      const info = sqlite
        .prepare('DELETE FROM batch_students WHERE id = ? AND batch_id = ? AND user_id = ?')
        .run(studentId, batchId, userId);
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
      return mapTicketRow(updated);
    },
    deleteSupportTicket(ticketId: string): boolean {
      const info = sqlite
        .prepare('DELETE FROM support_tickets WHERE id = ? AND user_id = ?')
        .run(ticketId, userId);
      return info.changes > 0;
    },
  };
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
           (SELECT COUNT(*) FROM caf_staff s WHERE s.user_id = u.id) AS staff_count,
           (SELECT COUNT(*) FROM inventory_items i WHERE i.user_id = u.id) AS inventory_count,
           (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) AS order_count,
           (SELECT COUNT(*) FROM school_batches b WHERE b.user_id = u.id) AS batch_count
         FROM users u
         ORDER BY u.created_at DESC`
      )
      .all() as Record<string, unknown>[];
    return rows.map((r) => ({
      ...mapUserRow(r),
      customerCount: Number(r.customer_count || 0),
      staffCount: Number(r.staff_count || 0),
      inventoryCount: Number(r.inventory_count || 0),
      orderCount: Number(r.order_count || 0),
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
    return getUserById(targetUserId);
  },
  deleteUser(targetUserId: string): boolean {
    const target = getUserById(targetUserId);
    if (!target || target.role === 'super_admin') return false;
    const info = sqlite
      .prepare("DELETE FROM users WHERE id = ? AND role != 'super_admin'")
      .run(targetUserId);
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
    return mapTicketRow(updated);
  },
  deleteSupportTicket(ticketId: string): boolean {
    const info = sqlite.prepare('DELETE FROM support_tickets WHERE id = ?').run(ticketId);
    return info.changes > 0;
  },
};
