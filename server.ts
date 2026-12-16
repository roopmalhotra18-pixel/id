import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { NextFunction, Request, Response } from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { createDefaultTemplate } from './src/defaults';
import {
  adminDb,
  createSessionRecord,
  createSupportTicketRecord,
  createUserAccount,
  ensureEnvSuperAdmin,
  findBatchOwnerByShareToken,
  forTenant,
  getPlatformSettings,
  getPublicPlatformStatus,
  getUserByEmail,
  getUserById,
  hashPassword,
  hasSuperAdminAccount,
  isSessionActive,
  revokeSession,
  safeEqualHex,
  updatePlatformSettings,
} from './src/db/database';
import {
  AuthUser,
  CardTemplateConfig,
  FormFieldsConfig,
  OrderStatus,
  SchoolBatch,
  StudentRecord,
  SupportCategory,
  SupportSource,
  SupportTicketStatus,
  UserRole,
} from './src/types';

dotenv.config();

const PORT = 3000;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours

interface TokenPayload {
  uid: string;
  role: UserRole;
  sid: string;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  auth?: {
    user: AuthUser;
    sid: string;
  };
}

function signToken(user: AuthUser): string {
  const { sid, expiresAt } = createSessionRecord(user.id, SESSION_TTL_MS);
  const payloadObj: TokenPayload = {
    uid: user.id,
    role: user.role,
    sid,
    exp: expiresAt,
  };
  const encoded = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('hex');
  return `${encoded}.${sig}`;
}

function extractBearer(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return undefined;
  if (!header.startsWith('Bearer ')) return undefined;
  return header.slice(7).trim();
}

function verifyBearerToken(token: string | undefined): { user: AuthUser; sid: string } | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('hex');
  if (!safeEqualHex(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.uid || !parsed.sid || !Number.isFinite(parsed.exp)) return null;
    if (Date.now() > parsed.exp) return null;
    if (!isSessionActive(parsed.sid, parsed.uid)) return null;
    const user = getUserById(parsed.uid);
    if (!user || user.status !== 'active') return null;
    return { user, sid: parsed.sid };
  } catch {
    return null;
  }
}

function requireUserAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const verified = verifyBearerToken(extractBearer(req));
  if (!verified) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  req.auth = verified;
  next();
}

function requireSuperAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const verified = verifyBearerToken(extractBearer(req));
  if (!verified) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (verified.user.role !== 'super_admin') {
    res.status(403).json({ error: 'Forbidden: Super-Admin access required.' });
    return;
  }
  req.auth = verified;
  next();
}

function cleanStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 120;
}

function isValidId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{2,80}$/.test(id);
}

function isValidShareToken(token: string): boolean {
  return /^[a-zA-Z0-9_-]{6,64}$/.test(token);
}

function isSafeImageAsset(val: unknown, maxBytes = 1_600_000): boolean {
  if (typeof val !== 'string') return false;
  if (val === '') return true;
  if (val.startsWith('/src/assets/images/') && !val.includes('..') && val.length < 240) {
    return /^[a-zA-Z0-9_./-]+$/.test(val);
  }
  if (val.length > maxBytes) return false;
  return /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(val);
}

function sanitizeStudentInput(body: Record<string, unknown>): {
  ok: true;
  data: Omit<StudentRecord, 'id' | 'updatedAt'>;
} | { ok: false; error: string } {
  const fullName = cleanStr(body.fullName, 100);
  const className = cleanStr(body.className, 60);
  const rollNumber =
    cleanStr(body.rollNumber, 40) || `ID-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const fatherName = cleanStr(body.fatherName, 100);
  const motherName = cleanStr(body.motherName, 100);
  const dob = cleanStr(body.dob, 24);
  const bloodGroup = cleanStr(body.bloodGroup, 12);
  const phone = cleanStr(body.phone, 36);
  const address = cleanStr(body.address, 180);
  const submittedBy = cleanStr(body.submittedBy, 80);
  const photoUrl = typeof body.photoUrl === 'string' ? body.photoUrl.trim() : '';

  if (fullName.length < 2) {
    return { ok: false, error: 'Student full name must be at least 2 characters.' };
  }
  if (!className) {
    return { ok: false, error: 'Class / Grade is required.' };
  }
  if (!isSafeImageAsset(photoUrl)) {
    return { ok: false, error: 'Invalid photo format or size exceeds 1.5MB limit.' };
  }

  return {
    ok: true,
    data: {
      fullName,
      className,
      rollNumber,
      fatherName,
      motherName,
      dob,
      bloodGroup,
      phone,
      address,
      photoUrl,
      submittedBy,
    },
  };
}

function sanitizeTemplateAssets(template: CardTemplateConfig): CardTemplateConfig {
  const def = createDefaultTemplate(template.header?.title || 'School ID Card');
  const safe = structuredClone(template);
  safe.language = safe.language || 'en';
  safe.fieldLabels = { ...def.fieldLabels, ...(safe.fieldLabels || {}) };
  safe.elements = { ...def.elements, ...(safe.elements || {}) };
  if (!isSafeImageAsset(safe.header.logoUrl, 2_000_000)) {
    safe.header.logoUrl = '';
  }
  if (!isSafeImageAsset(safe.footer.signatureUrl, 1_500_000)) {
    safe.footer.signatureUrl = '';
  }
  if (!isSafeImageAsset(safe.background.imageUrl, 3_500_000)) {
    safe.background.imageUrl = '';
  }
  return safe;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '16mb' }));

  // =========================================================================
  // 1. PUBLIC PLATFORM STATUS & MULTI-USER AUTHENTICATION
  // =========================================================================
  app.get('/api/auth/status', (_req, res) => {
    res.json(getPublicPlatformStatus());
  });

  app.post('/api/auth/signup', (req, res) => {
    const settings = getPlatformSettings();
    if (!settings.allowPublicSignup) {
      res.status(403).json({ error: 'Public registration is currently closed by the administrator.' });
      return;
    }

    const fullName = cleanStr(req.body?.fullName, 80);
    const businessName = cleanStr(req.body?.businessName, 100) || `${fullName}'s Workspace`;
    const email = cleanStr(req.body?.email, 120).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (fullName.length < 2) {
      res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      return;
    }
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 8 || password.length > 72) {
      res.status(400).json({ error: 'Password must be between 8 and 72 characters.' });
      return;
    }
    if (getUserByEmail(email)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    // Strictly force role = 'user' on public signup
    const user = createUserAccount({
      email,
      fullName,
      businessName,
      password,
      role: 'user',
    });
    const token = signToken(user);
    res.status(201).json({ token, user });
  });

  app.post('/api/auth/login', (req, res) => {
    const email = cleanStr(req.body?.email, 120).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!isValidEmail(email) || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const record = getUserByEmail(email);
    if (!record || record.role === 'super_admin') {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const computed = hashPassword(password, record.passwordSalt);
    if (!safeEqualHex(computed, record.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    if (record.status === 'suspended') {
      res.status(403).json({
        error: 'This account has been suspended. Please contact support for assistance.',
      });
      return;
    }

    const user = getUserById(record.id)!;
    const token = signToken(user);
    res.json({ token, user });
  });

  app.post('/api/auth/logout', (req: AuthenticatedRequest, res) => {
    const verified = verifyBearerToken(extractBearer(req));
    if (verified) {
      revokeSession(verified.sid);
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireUserAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.auth!.user });
  });

  // =========================================================================
  // 2. SEPARATE SUPER-ADMIN AUTH & MANAGEMENT PANEL (/api/admin/*)
  // =========================================================================
  app.post('/api/admin/claim', (req, res) => {
    if (hasSuperAdminAccount()) {
      res.status(409).json({ error: 'Super-admin account is already configured.' });
      return;
    }
    const email = cleanStr(req.body?.email, 120).toLowerCase();
    const fullName = cleanStr(req.body?.fullName, 80) || 'Platform Owner';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Valid admin email is required.' });
      return;
    }
    if (password.length < 8 || password.length > 72) {
      res.status(400).json({ error: 'Admin password must be between 8 and 72 characters.' });
      return;
    }
    if (getUserByEmail(email)) {
      res.status(409).json({ error: 'This email is already registered to a user account.' });
      return;
    }

    const adminUser = createUserAccount({
      email,
      fullName,
      businessName: 'Platform Owner Console',
      password,
      role: 'super_admin',
    });
    const token = signToken(adminUser);
    res.status(201).json({ token, user: adminUser });
  });

  app.post('/api/admin/login', (req, res) => {
    const email = cleanStr(req.body?.email, 120).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    const envPass = (process.env.SUPER_ADMIN_PASSCODE || '').trim();
    const envEmail = (process.env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase();

    if (envPass.length > 0) {
      if (envEmail && email !== envEmail) {
        res.status(401).json({ error: 'Invalid admin credentials.' });
        return;
      }
      if (!safeEqualHex(password, envPass)) {
        res.status(401).json({ error: 'Invalid admin credentials.' });
        return;
      }
      const adminUser = ensureEnvSuperAdmin(envEmail || email || 'owner@cardcraft.local', envPass);
      const token = signToken(adminUser);
      res.json({ token, user: adminUser });
      return;
    }

    if (!isValidEmail(email) || !password) {
      res.status(400).json({ error: 'Admin email and password are required.' });
      return;
    }

    const record = getUserByEmail(email);
    if (!record || record.role !== 'super_admin') {
      res.status(401).json({ error: 'Invalid super-admin credentials.' });
      return;
    }

    const computed = hashPassword(password, record.passwordSalt);
    if (!safeEqualHex(computed, record.passwordHash)) {
      res.status(401).json({ error: 'Invalid super-admin credentials.' });
      return;
    }

    const adminUser = getUserById(record.id)!;
    const token = signToken(adminUser);
    res.json({ token, user: adminUser });
  });

  app.get('/api/admin/overview', requireSuperAdmin, (_req, res) => {
    const users = adminDb.listUsers();
    const settings = getPlatformSettings();
    const tickets = adminDb.listAllSupportTickets();
    res.json({ users, settings, tickets });
  });

  app.get('/api/admin/users', requireSuperAdmin, (_req, res) => {
    res.json({ users: adminDb.listUsers() });
  });

  app.patch('/api/admin/users/:userId', requireSuperAdmin, (req, res) => {
    const { userId } = req.params;
    if (!isValidId(userId)) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }
    const status = req.body?.status === 'suspended' ? 'suspended' : req.body?.status === 'active' ? 'active' : null;
    if (!status) {
      res.status(400).json({ error: 'Valid status ("active" or "suspended") is required.' });
      return;
    }
    const updated = adminDb.updateUserStatus(userId, status);
    if (!updated) {
      res.status(404).json({ error: 'User not found or protected.' });
      return;
    }
    res.json({ user: updated });
  });

  app.delete('/api/admin/users/:userId', requireSuperAdmin, (req, res) => {
    const { userId } = req.params;
    if (!isValidId(userId)) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }
    const ok = adminDb.deleteUser(userId);
    if (!ok) {
      res.status(404).json({ error: 'User not found or cannot be deleted.' });
      return;
    }
    res.json({ ok: true });
  });

  app.patch('/api/admin/settings', requireSuperAdmin, (req, res) => {
    const updated = updatePlatformSettings({
      allowPublicSignup:
        typeof req.body?.allowPublicSignup === 'boolean' ? req.body.allowPublicSignup : undefined,
      supportPhone:
        typeof req.body?.supportPhone === 'string' ? req.body.supportPhone : undefined,
      platformNotice:
        typeof req.body?.platformNotice === 'string' ? req.body.platformNotice : undefined,
    });
    res.json({ settings: updated });
  });

  app.patch('/api/admin/tickets/:ticketId', requireSuperAdmin, (req, res) => {
    const { ticketId } = req.params;
    if (!isValidId(ticketId)) {
      res.status(400).json({ error: 'Invalid ticket ID.' });
      return;
    }
    const VALID_STATUSES = new Set<SupportTicketStatus>(['open', 'in_progress', 'resolved']);
    const rawStatus = cleanStr(req.body?.status, 24) as SupportTicketStatus;
    const status = VALID_STATUSES.has(rawStatus) ? rawStatus : undefined;
    const studioNote =
      req.body?.studioNote !== undefined ? cleanStr(req.body.studioNote, 600) : undefined;
    const updated = adminDb.updateSupportTicket(ticketId, { status, studioNote });
    if (!updated) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }
    res.json({ ticket: updated });
  });

  app.delete('/api/admin/tickets/:ticketId', requireSuperAdmin, (req, res) => {
    const { ticketId } = req.params;
    if (!isValidId(ticketId)) {
      res.status(400).json({ error: 'Invalid ticket ID.' });
      return;
    }
    const ok = adminDb.deleteSupportTicket(ticketId);
    if (!ok) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // =========================================================================
  // 3. STRICTLY TENANT-ISOLATED USER RESOURCE APIS (user_id Enforced in DB)
  // =========================================================================

  // --- A. CUSTOMERS ---
  app.get('/api/customers', requireUserAuth, (req: AuthenticatedRequest, res) => {
    const tenant = forTenant(req.auth!.user.id);
    res.json({ customers: tenant.listCustomers() });
  });

  app.get('/api/customers/:id', requireUserAuth, (req: AuthenticatedRequest, res) => {
    if (!isValidId(req.params.id)) {
      res.status(400).json({ error: 'Invalid customer ID.' });
      return;
    }
    const tenant = forTenant(req.auth!.user.id);
    const item = tenant.getCustomer(req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Customer not found.' });
      return;
    }
    res.json({ customer: item });
  });

  app.post('/api/customers', requireUserAuth, (req: AuthenticatedRequest, res) => {
    const fullName = cleanStr(req.body?.fullName, 100);
    if (fullName.length < 2) {
      res.status(400).json({ error: 'Customer name must be at least 2 characters.' });
      return;
    }
    const tenant = forTenant(req.auth!.user.id);
    const customer = tenant.createCustomer({
      fullName,
      email: cleanStr(req.body?.email, 120),
      phone: cleanStr(req.body?.phone, 36),
      company: cleanStr(req.body?.company, 100),
      address: cleanStr(req.body?.address, 200),
      notes: cleanStr(req.body?.notes, 500),
      status: req.body?.status === 'inactive' ? 'inactive' : 'active',
    });
    res.status(201).json({ customer });
  });

  app.patch('/api/customers/:id', requireUserAuth, (req: AuthenticatedRequest, res) => {
    if (!isValidId(req.params.id)) {
      res.status(400).json({ error: 'Invalid customer ID.' });
      return;
    }
    const fullName = cleanStr(req.body?.fullName, 100);
    if (fullName.length < 2) {
      res.status(400).json({ error: 'Customer name must be at least 2 characters.' });
      return;
    }
    const tenant = forTenant(req.auth!.user.id);
    const customer = tenant.updateCustomer(req.params.id, {
      fullName,
      email: cleanStr(req.body?.email, 120),
      phone: cleanStr(req.body?.phone, 36),
      company: cleanStr(req.body?.company, 100),
      address: cleanStr(req.body?.address, 200),
      notes: cleanStr(req.body?.notes, 500),
      status: req.body?.status === 'inactive' ? 'inactive' : 'active',
    });
    if (!customer) {
      res.status(404).json({ error: 'Customer not found.' });
      return;
    }
    res.json({ customer });
  });

  app.delete('/api/customers/:id', requireUserAuth, (req: AuthenticatedRequest, res) => {
    if (!isValidId(req.params.id)) {
      res.status(400).json({ error: 'Invalid customer ID.' });
      return;
    }
    const tenant = forTenant(req.auth!.user.id);
    const ok = tenant.deleteCustomer(req.params.id);
    if (!ok) {
      res.status(404).json({ error: 'Customer not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // --- B. CAF STAFF ---
  app.get('/api/staff', requireUserAuth, (req: AuthenticatedRequest, res) => {
    const tenant = forTenant(req.auth!.user.id);
    res.json({ staff: tenant.listStaff() });
  });

  app.get('/api/staff/:id', requireUserAuth, (req: AuthenticatedRequest, res) => {
    if (!isValidId(req.params.id)) {
      res.status(400).json({ error: 'Invalid staff ID.' });
      return;
    }
    const tenant = forTenant(req.auth!.user.id);
    const item = tenant.getStaff(req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Staff member not found.' });
      return;
    }
    res.json({ member: item });
  });

  app.post('/api/staff', requireUserAuth, (req: AuthenticatedRequest, res) => {
    const fullName = cleanStr(req.body?.fullName, 100);
    const roleTitle = cleanStr(req.body?.roleTitle, 80);
    if (fullName.length < 2 || !roleTitle) {
      res.status(400).json({ error: 'Staff name and role title are required.' });
      return;
    }
    const shift =
      req.body?.shift === 'morning' || req.body?.shift === 'evening' ? req.body.shift : 'full_day';
    const status =
      req.body?.status === 'on_leave' || req.body?.status === 'inactive'
        ? req.body.status
        : 'active';
    const tenant = forTenant(req.auth!.user.id);
    const member = tenant.createStaff({
      fullName,
      roleTitle,
      department: cleanStr(req.body?.department, 80) || 'Operations',
      employeeCode:
        cleanStr(req.body?.employeeCode, 40) ||
        `CAF-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      phone: cleanStr(req.body?.phone, 36),
      email: cleanStr(req.body?.email, 120),
      shift,
      status,
      joinedDate: cleanStr(req.body?.joinedDate, 24),
    });
    res.status(201).json({ member });
  });

  app.patch('/api/staff/:id', requireUserAuth, (req: AuthenticatedRequest, res) => {
    if (!isValidId(req.params.id)) {
      res.status(400).json({ error: 'Invalid staff ID.' });
      return;
    }
    const fullName = cleanStr(req.body?.fullName, 100);
    const roleTitle = cleanStr(req.body?.roleTitle, 80);
    if (fullName.length < 2 || !roleTitle) {
      res.status(400).json({ error: 'Staff name and role title are required.' });
      return;
    }
    const shift =
      req.body?.shift === 'morning' || req.body?.shift === 'evening' ? req.body.shift : 'full_day';
    const status =
      req.body?.status === 'on_leave' || req.body?.status === 'inactive'
        ? req.body.status
        : 'active';
    const tenant = forTenant(req.auth!.user.id);
    const member = tenant.updateStaff(req.params.id, {
      fullName,
      roleTitle,
      department: cleanStr(req.body?.department, 80) || 'Operations',
      employeeCode: cleanStr(req.body?.employeeCode, 40),
      phone: cleanStr(req.body?.phone, 36),
      email: cleanStr(req.body?.email, 120),
      shift,
      status,
      joinedDate: cleanStr(req.body?.joinedDate, 24),
    });
    if (!member) {
      res.status(404).json({ error: 'Staff member not found.' });
      return;
    }
    res.json({ member });
  });

  app.delete('/api/staff/:id', requireUserAuth, (req: AuthenticatedRequest, res) => {
    if (!isValidId(req.params.id)) {
      res.status(400).json({ error: 'Invalid staff ID.' });
      return;
    }
    const tenant = forTenant(req.auth!.user.id);
    const ok = tenant.deleteStaff(req.params.id);
    if (!ok) {
      res.status(404).json({ error: 'Staff member not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // --- C. INVENTORY ---
  app.get('/api/inventory', requireUserAuth, (req: AuthenticatedRequest, res) => {
    const tenant = forTenant(req.auth!.user.id);
    res.json({ items: tenant.listInventory() });
  });

  app.get('/api/inventory/:id', requireUserAuth, (req: AuthenticatedRequest, res) => {
    if (!isValidId(req.params.id)) {
      res.status(400).json({ error: 'Invalid inventory ID.' });
      return;
    }
    const tenant = forTenant(req.auth!.user.id);
    const item = tenant.getInventoryItem(req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Inventory item not found.' });
      return;
    }
    res.json({ item });
  });

  app.post('/api/inventory', requireUserAuth, (req: AuthenticatedRequest, res) => {
    const itemName = cleanStr(req.body?.itemName, 120);
    if (itemName.length < 2) {
      res.status(400).json({ error: 'Item name must be at least 2 characters.' });
      return;
    }
    const quantity = Math.max(0, Math.min(1_000_000, Math.round(Number(req.body?.quantity) || 0)));
    const reorderLevel = Math.max(
      0,
      Math.min(1_000_000, Math.round(Number(req.body?.reorderLevel) || 0))
    );
    const unitPrice = Math.max(0, Math.min(10_000_000, Number(req.body?.unitPrice) || 0));

    const tenant = forTenant(req.auth!.user.id);
    const item = tenant.createInventoryItem({
      sku:
        cleanStr(req.body?.sku, 40) ||
        `SKU-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      itemName,
      category: cleanStr(req.body?.category, 60) || 'Card Stock',
      quantity,
      reorderLevel,
      unitPrice,
      supplier: cleanStr(req.body?.supplier, 100),
    });
    res.status(201).json({ item });
  });

  app.patch('/api/inventory/:id', requireUserAuth, (req: AuthenticatedRequest, res) => {
    if (!isValidId(req.params.id)) {
      res.status(400).json({ error: 'Invalid inventory ID.' });
      return;
    }
    const itemName = cleanStr(req.body?.itemName, 120);
    if (itemName.length < 2) {
      res.status(400).json({ error: 'Item name must be at least 2 characters.' });
      return;
    }
    const quantity = Math.max(0, Math.min(1_000_000, Math.round(Number(req.body?.quantity) || 0)));
    const reorderLevel = Math.max(
      0,
      Math.min(1_000_000, Math.round(Number(req.body?.reorderLevel) || 0))
    );
    const unitPrice = Math.max(0, Math.min(10_000_000, Number(req.body?.unitPrice) || 0));

    const tenant = forTenant(req.auth!.user.id);
    const item = tenant.updateInventoryItem(req.params.id, {
      sku: cleanStr(req.body?.sku, 40),
      itemName,
      category: cleanStr(req.body?.category, 60) || 'Card Stock',
      quantity,
      reorderLevel,
      unitPrice,
      supplier: cleanStr(req.body?.supplier, 100),
    });
    if (!item) {
      res.status(404).json({ error: 'Inventory item not found.' });
      return;
    }
    res.json({ item });
  });

  app.delete('/api/inventory/:id', requireUserAuth, (req: AuthenticatedRequest, res) => {
    if (!isValidId(req.params.id)) {
      res.status(400).json({ error: 'Invalid inventory ID.' });
      return;
    }
    const tenant = forTenant(req.auth!.user.id);
    const ok = tenant.deleteInventoryItem(req.params.id);
    if (!ok) {
      res.status(404).json({ error: 'Inventory item not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // --- D. ORDERS ---
  const VALID_ORDER_STATUSES = new Set<OrderStatus>([
    'pending',
    'processing',
    'completed',
    'cancelled',
  ]);

  app.get('/api/orders', requireUserAuth, (req: AuthenticatedRequest, res) => {
    const tenant = forTenant(req.auth!.user.id);
    res.json({ orders: tenant.listOrders() });
  });

  app.get('/api/orders/:id', requireUserAuth, (req: AuthenticatedRequest, res) => {
    if (!isValidId(req.params.id)) {
      res.status(400).json({ error: 'Invalid order ID.' });
      return;
    }
    const tenant = forTenant(req.auth!.user.id);
    const order = tenant.getOrder(req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    res.json({ order });
  });

  app.post('/api/orders', requireUserAuth, (req: AuthenticatedRequest, res) => {
    const customerName = cleanStr(req.body?.customerName, 100);
    const itemSummary = cleanStr(req.body?.itemSummary, 160);
    if (customerName.length < 2 || itemSummary.length < 2) {
      res.status(400).json({ error: 'Customer name and order item summary are required.' });
      return;
    }
    const rawStatus = cleanStr(req.body?.status, 24) as OrderStatus;
    const status: OrderStatus = VALID_ORDER_STATUSES.has(rawStatus) ? rawStatus : 'pending';
    const quantity = Math.max(1, Math.min(1_000_000, Math.round(Number(req.body?.quantity) || 1)));
    const totalAmount = Math.max(0, Math.min(100_000_000, Number(req.body?.totalAmount) || 0));

    const tenant = forTenant(req.auth!.user.id);
    const order = tenant.createOrder({
      customerId: cleanStr(req.body?.customerId, 80),
      customerName,
      itemSummary,
      quantity,
      totalAmount,
      status,
      dueDate: cleanStr(req.body?.dueDate, 24),
      notes: cleanStr(req.body?.notes, 500),
    });
    res.status(201).json({ order });
  });

  app.patch('/api/orders/:id', requireUserAuth, (req: AuthenticatedRequest, res) => {
    if (!isValidId(req.params.id)) {
      res.status(400).json({ error: 'Invalid order ID.' });
      return;
    }
    const customerName = cleanStr(req.body?.customerName, 100);
    const itemSummary = cleanStr(req.body?.itemSummary, 160);
    if (customerName.length < 2 || itemSummary.length < 2) {
      res.status(400).json({ error: 'Customer name and order item summary are required.' });
      return;
    }
    const rawStatus = cleanStr(req.body?.status, 24) as OrderStatus;
    const status: OrderStatus = VALID_ORDER_STATUSES.has(rawStatus) ? rawStatus : 'pending';
    const quantity = Math.max(1, Math.min(1_000_000, Math.round(Number(req.body?.quantity) || 1)));
    const totalAmount = Math.max(0, Math.min(100_000_000, Number(req.body?.totalAmount) || 0));

    const tenant = forTenant(req.auth!.user.id);
    const order = tenant.updateOrder(req.params.id, {
      customerId: cleanStr(req.body?.customerId, 80),
      customerName,
      itemSummary,
      quantity,
      totalAmount,
      status,
      dueDate: cleanStr(req.body?.dueDate, 24),
      notes: cleanStr(req.body?.notes, 500),
    });
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    res.json({ order });
  });

  app.delete('/api/orders/:id', requireUserAuth, (req: AuthenticatedRequest, res) => {
    if (!isValidId(req.params.id)) {
      res.status(400).json({ error: 'Invalid order ID.' });
      return;
    }
    const tenant = forTenant(req.auth!.user.id);
    const ok = tenant.deleteOrder(req.params.id);
    if (!ok) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // --- E. ID CARD STUDIO BATCHES & STUDENTS (Strictly Per-User) ---
  app.get('/api/studio/batches', requireUserAuth, (req: AuthenticatedRequest, res) => {
    const tenant = forTenant(req.auth!.user.id);
    res.json({ batches: tenant.listBatches() });
  });

  app.get('/api/studio/batches/:batchId', requireUserAuth, (req: AuthenticatedRequest, res) => {
    if (!isValidId(req.params.batchId)) {
      res.status(400).json({ error: 'Invalid batch ID.' });
      return;
    }
    const tenant = forTenant(req.auth!.user.id);
    const batch = tenant.getBatch(req.params.batchId);
    if (!batch) {
      res.status(404).json({ error: 'Batch not found.' });
      return;
    }
    res.json({ batch });
  });

  app.post('/api/studio/batches', requireUserAuth, (req: AuthenticatedRequest, res) => {
    const schoolName = cleanStr(req.body?.schoolName, 100);
    const batchName = cleanStr(req.body?.batchName, 100) || 'Annual ID Batch';
    const academicYear = cleanStr(req.body?.academicYear, 30) || '2026–2027';
    const teacherInstructions =
      cleanStr(req.body?.teacherInstructions, 400) ||
      'Please enter accurate student details and upload or capture a clear front-facing portrait photo.';

    if (schoolName.length < 2) {
      res.status(400).json({ error: 'School or institution name is required.' });
      return;
    }

    const tenant = forTenant(req.auth!.user.id);
    const batch = tenant.createBatch({
      schoolName,
      batchName,
      academicYear,
      teacherInstructions,
    });
    res.status(201).json({ batch });
  });

  app.patch('/api/studio/batches/:batchId', requireUserAuth, (req: AuthenticatedRequest, res) => {
    const { batchId } = req.params;
    if (!isValidId(batchId)) {
      res.status(400).json({ error: 'Invalid batch ID.' });
      return;
    }
    const tenant = forTenant(req.auth!.user.id);
    const current = tenant.getBatch(batchId);
    if (!current) {
      res.status(404).json({ error: 'Batch not found.' });
      return;
    }
    const ff = req.body?.formFields as Partial<FormFieldsConfig> | undefined;
    const next: SchoolBatch = {
      ...current,
      schoolName:
        req.body?.schoolName !== undefined
          ? cleanStr(req.body.schoolName, 100) || current.schoolName
          : current.schoolName,
      batchName:
        req.body?.batchName !== undefined
          ? cleanStr(req.body.batchName, 100) || current.batchName
          : current.batchName,
      academicYear:
        req.body?.academicYear !== undefined
          ? cleanStr(req.body.academicYear, 30) || current.academicYear
          : current.academicYear,
      formPaused:
        typeof req.body?.formPaused === 'boolean' ? req.body.formPaused : current.formPaused,
      teacherInstructions:
        req.body?.teacherInstructions !== undefined
          ? cleanStr(req.body.teacherInstructions, 400)
          : current.teacherInstructions,
      formFields:
        ff && typeof ff === 'object'
          ? {
              requirePhoto: Boolean(ff.requirePhoto),
              showFamilyNames:
                ff.showFamilyNames !== undefined
                  ? Boolean(ff.showFamilyNames)
                  : current.formFields.showFamilyNames,
              showDob: Boolean(ff.showDob),
              showBloodGroup: Boolean(ff.showBloodGroup),
              showPhone: Boolean(ff.showPhone),
              showAddress: Boolean(ff.showAddress),
            }
          : current.formFields,
      template:
        req.body?.template && typeof req.body.template === 'object'
          ? sanitizeTemplateAssets(req.body.template as CardTemplateConfig)
          : current.template,
      updatedAt: new Date().toISOString(),
    };

    if (req.body?.regenerateToken === true) {
      const slug = next.schoolName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 20);
      next.shareToken = `${slug || 'school'}-${crypto.randomBytes(5).toString('hex')}`;
    }

    const updated = tenant.updateBatch(batchId, next);
    if (!updated) {
      res.status(404).json({ error: 'Batch not found.' });
      return;
    }
    res.json({ batch: updated });
  });

  app.delete('/api/studio/batches/:batchId', requireUserAuth, (req: AuthenticatedRequest, res) => {
    const { batchId } = req.params;
    if (!isValidId(batchId)) {
      res.status(400).json({ error: 'Invalid batch ID.' });
      return;
    }
    const tenant = forTenant(req.auth!.user.id);
    if (!tenant.deleteBatch(batchId)) {
      res.status(404).json({ error: 'Batch not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post(
    '/api/studio/batches/:batchId/students',
    requireUserAuth,
    (req: AuthenticatedRequest, res) => {
      const { batchId } = req.params;
      if (!isValidId(batchId)) {
        res.status(400).json({ error: 'Invalid batch ID.' });
        return;
      }
      const parsed = sanitizeStudentInput(req.body || {});
      if (parsed.ok === false) {
        res.status(400).json({ error: parsed.error });
        return;
      }
      const tenant = forTenant(req.auth!.user.id);
      const student = tenant.addBatchStudent(batchId, parsed.data);
      if (!student) {
        res.status(404).json({ error: 'Batch not found.' });
        return;
      }
      res.status(201).json({ student });
    }
  );

  app.post(
    '/api/studio/batches/:batchId/students/bulk',
    requireUserAuth,
    (req: AuthenticatedRequest, res) => {
      const { batchId } = req.params;
      if (!isValidId(batchId)) {
        res.status(400).json({ error: 'Invalid batch ID.' });
        return;
      }
      const tenant = forTenant(req.auth!.user.id);
      const batch = tenant.getBatch(batchId);
      if (!batch) {
        res.status(404).json({ error: 'Batch not found.' });
        return;
      }
      const incoming = req.body?.students;
      if (!Array.isArray(incoming) || incoming.length === 0 || incoming.length > 1000) {
        res.status(400).json({ error: 'Provide between 1 and 1000 student entries.' });
        return;
      }

      const byRoll = new Map<string, StudentRecord>();
      batch.students.forEach((s) => byRoll.set(s.rollNumber.toLowerCase(), s));

      let added = 0;
      let updated = 0;
      let skipped = 0;

      for (const raw of incoming) {
        if (!raw || typeof raw !== 'object') {
          skipped++;
          continue;
        }
        const parsed = sanitizeStudentInput(raw as Record<string, unknown>);
        if (parsed.ok === false) {
          skipped++;
          continue;
        }
        const key = parsed.data.rollNumber.toLowerCase();
        const match = byRoll.get(key);
        if (match) {
          tenant.updateBatchStudent(batchId, match.id, {
            ...parsed.data,
            photoUrl: parsed.data.photoUrl || match.photoUrl,
          });
          updated++;
        } else {
          const created = tenant.addBatchStudent(batchId, parsed.data);
          if (created) byRoll.set(key, created);
          added++;
        }
      }

      res.json({ added, updated, skipped, batch: tenant.getBatch(batchId) });
    }
  );

  app.post(
    '/api/studio/batches/:batchId/photos',
    requireUserAuth,
    (req: AuthenticatedRequest, res) => {
      const { batchId } = req.params;
      if (!isValidId(batchId)) {
        res.status(400).json({ error: 'Invalid batch ID.' });
        return;
      }
      const tenant = forTenant(req.auth!.user.id);
      const batch = tenant.getBatch(batchId);
      if (!batch) {
        res.status(404).json({ error: 'Batch not found.' });
        return;
      }
      const items = req.body?.photos;
      if (!Array.isArray(items) || items.length === 0 || items.length > 500) {
        res.status(400).json({ error: 'Provide 1 to 500 photo entries.' });
        return;
      }
      const photoMap = new Map<string, string>();
      for (const item of items) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const roll = cleanStr(rec.rollNumber ?? rec.key, 40).toLowerCase();
        const photoUrl = rec.photoUrl;
        if (roll && isSafeImageAsset(photoUrl)) {
          photoMap.set(roll, photoUrl as string);
        }
      }
      let matched = 0;
      for (const st of batch.students) {
        const hit = photoMap.get(st.rollNumber.toLowerCase());
        if (hit) {
          matched++;
          tenant.updateBatchStudent(batchId, st.id, {
            fullName: st.fullName,
            className: st.className,
            rollNumber: st.rollNumber,
            fatherName: st.fatherName,
            motherName: st.motherName,
            dob: st.dob,
            bloodGroup: st.bloodGroup,
            phone: st.phone,
            address: st.address,
            photoUrl: hit,
            submittedBy: st.submittedBy,
          });
        }
      }
      res.json({ matched, batch: tenant.getBatch(batchId) });
    }
  );

  app.patch(
    '/api/studio/batches/:batchId/students/:studentId',
    requireUserAuth,
    (req: AuthenticatedRequest, res) => {
      const { batchId, studentId } = req.params;
      if (!isValidId(batchId) || !isValidId(studentId)) {
        res.status(400).json({ error: 'Invalid identifier.' });
        return;
      }
      const parsed = sanitizeStudentInput(req.body || {});
      if (parsed.ok === false) {
        res.status(400).json({ error: parsed.error });
        return;
      }
      const tenant = forTenant(req.auth!.user.id);
      const student = tenant.updateBatchStudent(batchId, studentId, parsed.data);
      if (!student) {
        res.status(404).json({ error: 'Batch or student not found.' });
        return;
      }
      res.json({ student });
    }
  );

  app.delete(
    '/api/studio/batches/:batchId/students/:studentId',
    requireUserAuth,
    (req: AuthenticatedRequest, res) => {
      const { batchId, studentId } = req.params;
      if (!isValidId(batchId) || !isValidId(studentId)) {
        res.status(400).json({ error: 'Invalid identifier.' });
        return;
      }
      const tenant = forTenant(req.auth!.user.id);
      if (!tenant.deleteBatchStudent(batchId, studentId)) {
        res.status(404).json({ error: 'Batch or student not found.' });
        return;
      }
      res.json({ ok: true });
    }
  );

  // --- F. ISOLATED TEACHER INTAKE PORTAL (/api/portal/:shareToken) ---
  app.get('/api/portal/:shareToken', (req, res) => {
    const { shareToken } = req.params;
    if (!isValidShareToken(shareToken)) {
      res.status(404).json({ error: 'Invalid or expired school form link.' });
      return;
    }
    const owner = findBatchOwnerByShareToken(shareToken);
    if (!owner) {
      res.status(404).json({ error: 'School intake form not found.' });
      return;
    }
    const batch = forTenant(owner.userId).getBatch(owner.batchId);
    if (!batch) {
      res.status(404).json({ error: 'School intake form not found.' });
      return;
    }
    res.json({
      schoolName: batch.schoolName,
      batchName: batch.batchName,
      academicYear: batch.academicYear,
      formPaused: batch.formPaused,
      teacherInstructions: batch.teacherInstructions,
      formFields: batch.formFields,
      students: batch.students,
    });
  });

  app.post('/api/portal/:shareToken/students', (req, res) => {
    const { shareToken } = req.params;
    if (!isValidShareToken(shareToken)) {
      res.status(404).json({ error: 'Invalid or expired school form link.' });
      return;
    }
    const owner = findBatchOwnerByShareToken(shareToken);
    if (!owner) {
      res.status(404).json({ error: 'School intake form not found.' });
      return;
    }
    const tenant = forTenant(owner.userId);
    const batch = tenant.getBatch(owner.batchId);
    if (!batch) {
      res.status(404).json({ error: 'School intake form not found.' });
      return;
    }
    if (batch.formPaused) {
      res.status(403).json({ error: 'Submissions for this form are currently paused.' });
      return;
    }
    const parsed = sanitizeStudentInput(req.body || {});
    if (parsed.ok === false) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    if (batch.formFields.requirePhoto && !parsed.data.photoUrl) {
      res.status(400).json({ error: 'A student portrait photo is required for this school.' });
      return;
    }
    const student = tenant.addBatchStudent(owner.batchId, parsed.data);
    res.status(201).json({ student });
  });

  app.patch('/api/portal/:shareToken/students/:studentId', (req, res) => {
    const { shareToken, studentId } = req.params;
    if (!isValidShareToken(shareToken) || !isValidId(studentId)) {
      res.status(400).json({ error: 'Invalid link or student identifier.' });
      return;
    }
    const owner = findBatchOwnerByShareToken(shareToken);
    if (!owner) {
      res.status(404).json({ error: 'School intake form not found.' });
      return;
    }
    const tenant = forTenant(owner.userId);
    const batch = tenant.getBatch(owner.batchId);
    if (!batch) {
      res.status(404).json({ error: 'School intake form not found.' });
      return;
    }
    if (batch.formPaused) {
      res.status(403).json({ error: 'Edits are paused because this form is currently closed.' });
      return;
    }
    const parsed = sanitizeStudentInput(req.body || {});
    if (parsed.ok === false) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    const updatedStudent = tenant.updateBatchStudent(owner.batchId, studentId, parsed.data);
    if (!updatedStudent) {
      res.status(404).json({ error: 'Student entry not found.' });
      return;
    }
    res.json({ student: updatedStudent });
  });

  app.delete('/api/portal/:shareToken/students/:studentId', (req, res) => {
    const { shareToken, studentId } = req.params;
    if (!isValidShareToken(shareToken) || !isValidId(studentId)) {
      res.status(400).json({ error: 'Invalid link or student identifier.' });
      return;
    }
    const owner = findBatchOwnerByShareToken(shareToken);
    if (!owner) {
      res.status(404).json({ error: 'School intake form not found.' });
      return;
    }
    const tenant = forTenant(owner.userId);
    const batch = tenant.getBatch(owner.batchId);
    if (!batch) {
      res.status(404).json({ error: 'School intake form not found.' });
      return;
    }
    if (batch.formPaused) {
      res.status(403).json({ error: 'Form is currently closed.' });
      return;
    }
    if (!tenant.deleteBatchStudent(owner.batchId, studentId)) {
      res.status(404).json({ error: 'Student entry not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // --- G. CUSTOMER SUPPORT TICKETS (User-Scoped + Public Submission) ---
  const VALID_CATEGORIES = new Set<SupportCategory>([
    'portal_help',
    'card_design',
    'bulk_import',
    'print_export',
    'billing_account',
    'other',
  ]);
  const VALID_STATUSES = new Set<SupportTicketStatus>(['open', 'in_progress', 'resolved']);
  const VALID_SOURCES = new Set<SupportSource>(['studio', 'teacher_portal', 'login_gate']);

  app.post('/api/support/tickets', (req: AuthenticatedRequest, res) => {
    const requesterName = cleanStr(req.body?.requesterName, 80);
    const phoneOrEmail = cleanStr(req.body?.phoneOrEmail, 80);
    const subject = cleanStr(req.body?.subject, 120);
    const message = cleanStr(req.body?.message, 1200);
    const rawCategory = cleanStr(req.body?.category, 40) as SupportCategory;
    const rawSource = cleanStr(req.body?.source, 40) as SupportSource;
    const shareToken = cleanStr(req.body?.shareToken, 64);

    if (requesterName.length < 2) {
      res.status(400).json({ error: 'Please enter your name (at least 2 characters).' });
      return;
    }
    if (phoneOrEmail.length < 5) {
      res.status(400).json({ error: 'Please enter a valid phone number or email address.' });
      return;
    }
    if (subject.length < 3 || message.length < 5) {
      res.status(400).json({ error: 'Please provide a brief subject and description.' });
      return;
    }

    const category: SupportCategory = VALID_CATEGORIES.has(rawCategory) ? rawCategory : 'other';
    const source: SupportSource = VALID_SOURCES.has(rawSource) ? rawSource : 'studio';

    let userId: string | null = null;
    let schoolName = cleanStr(req.body?.schoolName, 100) || 'General Inquiry';

    const verified = verifyBearerToken(extractBearer(req));
    if (verified) {
      userId = verified.user.id;
    } else if (source === 'teacher_portal' && isValidShareToken(shareToken)) {
      const owner = findBatchOwnerByShareToken(shareToken);
      if (owner) {
        userId = owner.userId;
        const b = forTenant(owner.userId).getBatch(owner.batchId);
        if (b) schoolName = b.schoolName;
      }
    }

    const ticket = createSupportTicketRecord({
      userId,
      source,
      schoolName,
      requesterName,
      phoneOrEmail,
      category,
      subject,
      message,
    });

    res.status(201).json({
      ticket: {
        id: ticket.id,
        ticketCode: ticket.ticketCode,
        status: ticket.status,
        createdAt: ticket.createdAt,
      },
    });
  });

  app.get('/api/studio/support/tickets', requireUserAuth, (req: AuthenticatedRequest, res) => {
    const tenant = forTenant(req.auth!.user.id);
    res.json({ tickets: tenant.listSupportTickets() });
  });

  app.patch(
    '/api/studio/support/tickets/:ticketId',
    requireUserAuth,
    (req: AuthenticatedRequest, res) => {
      const { ticketId } = req.params;
      if (!isValidId(ticketId)) {
        res.status(400).json({ error: 'Invalid ticket ID.' });
        return;
      }
      const rawStatus = cleanStr(req.body?.status, 24) as SupportTicketStatus;
      const status = VALID_STATUSES.has(rawStatus) ? rawStatus : undefined;
      const studioNote =
        req.body?.studioNote !== undefined ? cleanStr(req.body.studioNote, 600) : undefined;
      const tenant = forTenant(req.auth!.user.id);
      const updated = tenant.updateSupportTicket(ticketId, { status, studioNote });
      if (!updated) {
        res.status(404).json({ error: 'Support ticket not found.' });
        return;
      }
      res.json({ ticket: updated });
    }
  );

  app.delete(
    '/api/studio/support/tickets/:ticketId',
    requireUserAuth,
    (req: AuthenticatedRequest, res) => {
      const { ticketId } = req.params;
      if (!isValidId(ticketId)) {
        res.status(400).json({ error: 'Invalid ticket ID.' });
        return;
      }
      const tenant = forTenant(req.auth!.user.id);
      if (!tenant.deleteSupportTicket(ticketId)) {
        res.status(404).json({ error: 'Support ticket not found.' });
        return;
      }
      res.json({ ok: true });
    }
  );

  // --- Vite Dev / Production Static Serving ---
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CardCraft Studio SaaS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
