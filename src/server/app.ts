import crypto from 'crypto';
import express, { NextFunction, Request, Response } from 'express';
import {
  createDefaultTemplate,
  getSubscriptionAccessState,
  isAuthorizedOwnerEmail,
  OWNER_EMAIL,
  OWNER_NAME,
  SUBSCRIPTION_PLANS,
  SUPPORT_PHONE,
} from '../defaults';
import {
  adminDb,
  createSessionRecord,
  createSupportTicketRecord,
  createUserAccount,
  ensureEnvSuperAdmin,
  findBatchOwnerByShareToken,
  forTenant,
  getOrCreatePersistentSessionSecret,
  getPaymentTransactionByOrderIdGlobal,
  getPlatformSettings,
  getPublicPlatformStatus,
  getUserByEmail,
  getUserById,
  hashPassword,
  hasSuperAdminAccount,
  initDatabasePersistence,
  isSessionActive,
  markRazorpayPaymentCapturedAndActivate,
  promoteOwnerUserToSuperAdmin,
  revokeSession,
  safeEqualHex,
  updatePlatformSettings,
} from '../db/database';
import {
  AuthUser,
  CardTemplateConfig,
  FormFieldsConfig,
  SchoolBatch,
  StudentRecord,
  SubscriptionPlanId,
  SupportCategory,
  SupportSource,
  SupportTicketStatus,
  UserRole,
} from '../types';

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

function cleanStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function cleanEmail(val: unknown): string {
  if (typeof val !== 'string') return '';
  return val.replace(/\s+/g, '').toLowerCase().slice(0, 120);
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

function sanitizeStudentInput(body: Record<string, unknown>):
  | {
      ok: true;
      data: Omit<StudentRecord, 'id' | 'updatedAt'>;
    }
  | { ok: false; error: string } {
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

const RAZORPAY_PLAN_PRICING_CENTS: Record<'monthly' | 'yearly', number> = {
  monthly: 1300,
  yearly: 11600,
};

function getRazorpayConfig() {
  const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  const webhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();
  return {
    keyId,
    keySecret,
    webhookSecret,
    checkoutConfigured: Boolean(keyId && keySecret),
  };
}

export async function createApiApp(): Promise<express.Express> {
  await initDatabasePersistence();
  const SESSION_SECRET = getOrCreatePersistentSessionSecret();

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

  function requireActiveSubscription(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): void {
    const user = req.auth?.user;
    if (!user) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }
    const access = getSubscriptionAccessState(user);
    if (access.isExpired) {
      res.status(403).json({
        error:
          '1-Day Trial Expired — Subscribe to Continue ($13/mo or $116/yr). Full Backup (.json) and CSV exports remain available.',
        code: 'TRIAL_EXPIRED',
      });
      return;
    }
    next();
  }

  function isBatchOwnerSubscriptionActive(userId: string): boolean {
    const ownerUser = getUserById(userId);
    if (!ownerUser || ownerUser.status !== 'active') return false;
    return !getSubscriptionAccessState(ownerUser).isExpired;
  }

  function requireSuperAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
    const verified = verifyBearerToken(extractBearer(req));
    if (!verified) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (verified.user.role !== 'super_admin' || !isAuthorizedOwnerEmail(verified.user.email)) {
      res.status(403).json({
        error: `Forbidden: Owner Admin Console access is restricted exclusively to ${OWNER_NAME} (${OWNER_EMAIL}).`,
      });
      return;
    }
    req.auth = verified;
    next();
  }

  const app = express();
  app.set('trust proxy', 1);

  // Normalize Netlify Functions base path (/.netlify/functions/api/* -> /api/*)
  app.use((req, _res, next) => {
    if (req.url.startsWith('/.netlify/functions/api')) {
      const stripped = req.url.slice('/.netlify/functions/api'.length);
      req.url = stripped.startsWith('/api')
        ? stripped
        : `/api${stripped.startsWith('/') ? stripped : `/${stripped}`}`;
    }
    next();
  });

  // Guarantee JSON Content-Type header for all /api/* responses
  app.use('/api', (_req, res, next) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    next();
  });

  // Razorpay Webhook MUST be mounted BEFORE express.json() so HMAC SHA-256 validates exact raw bytes
  app.post(
    '/api/payments/razorpay/webhook',
    express.raw({ type: 'application/json', limit: '2mb' }),
    (req, res) => {
      const { webhookSecret } = getRazorpayConfig();
      if (!webhookSecret) {
        res.status(503).json({ error: 'Razorpay webhook secret is not configured.' });
        return;
      }

      const sigHeader = req.headers['x-razorpay-signature'];
      const signature = typeof sigHeader === 'string' ? sigHeader.trim().toLowerCase() : '';
      if (!signature || !Buffer.isBuffer(req.body)) {
        res.status(400).json({ error: 'Missing webhook signature or raw payload.' });
        return;
      }

      const expectedSig = crypto
        .createHmac('sha256', webhookSecret)
        .update(req.body)
        .digest('hex');
      if (!safeEqualHex(signature, expectedSig)) {
        res.status(400).json({ error: 'Invalid webhook signature.' });
        return;
      }

      let payload: Record<string, unknown>;
      try {
        payload = JSON.parse(req.body.toString('utf8')) as Record<string, unknown>;
      } catch {
        res.status(400).json({ error: 'Malformed JSON payload.' });
        return;
      }

      const event = typeof payload.event === 'string' ? payload.event : '';
      if (event !== 'payment.captured') {
        res.json({ ok: true, ignored: true, event });
        return;
      }

      const paymentEntity = (
        payload.payload as { payment?: { entity?: Record<string, unknown> } } | undefined
      )?.payment?.entity;

      const orderId =
        paymentEntity && typeof paymentEntity.order_id === 'string'
          ? paymentEntity.order_id.trim()
          : '';
      const paymentId =
        paymentEntity && typeof paymentEntity.id === 'string' ? paymentEntity.id.trim() : '';
      const amount = Number(paymentEntity?.amount);
      const currency =
        paymentEntity && typeof paymentEntity.currency === 'string'
          ? paymentEntity.currency.trim().toUpperCase()
          : '';

      if (!orderId || !paymentId || !Number.isFinite(amount) || currency !== 'USD') {
        res.status(400).json({ error: 'Invalid payment.captured entity fields.' });
        return;
      }

      const existingOrder = getPaymentTransactionByOrderIdGlobal(orderId);
      if (!existingOrder) {
        res.json({ ok: true, ignored: true, reason: 'order_not_found' });
        return;
      }

      const expectedAmount = RAZORPAY_PLAN_PRICING_CENTS[existingOrder.planId];
      if (amount !== expectedAmount) {
        res.status(400).json({ error: 'Captured payment amount does not match plan price.' });
        return;
      }

      const result = markRazorpayPaymentCapturedAndActivate({
        orderId,
        paymentId,
        signature,
        verifiedVia: 'webhook',
        expectedAmountCents: expectedAmount,
        expectedCurrency: 'USD',
      });

      if (result.status === 'amount_mismatch') {
        res.status(400).json({ error: 'Captured payment amount or currency mismatch.' });
        return;
      }

      res.json({
        ok: true,
        status: result.status,
        alreadyProcessed: result.status === 'already_captured',
      });
    }
  );

  app.use(express.json({ limit: '16mb' }));

  // =========================================================================
  // 1. PUBLIC PLATFORM STATUS & MULTI-USER AUTHENTICATION
  // =========================================================================
  app.get('/api/auth/status', (_req, res) => {
    res.json(getPublicPlatformStatus());
  });

  app.post('/api/auth/signup', (req, res) => {
    try {
      const rawBody =
        typeof req.body === 'string'
          ? (JSON.parse(req.body || '{}') as Record<string, unknown>)
          : ((req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>);

      const settings = getPlatformSettings();
      if (!settings.allowPublicSignup) {
        res.status(403).json({ error: 'Public registration is currently closed by the administrator.' });
        return;
      }

      const fullName = cleanStr(rawBody.fullName, 80);
      const businessName = cleanStr(rawBody.businessName, 100) || `${fullName}'s Workspace`;
      const email = cleanEmail(rawBody.email);
      const password = typeof rawBody.password === 'string' ? rawBody.password : '';

      if (fullName.length < 2) {
        res.status(400).json({ error: 'Full name must be at least 2 characters.' });
        return;
      }
      if (!isValidEmail(email)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (isAuthorizedOwnerEmail(email)) {
        res.status(403).json({
          error: 'This email is reserved for the site owner. Use the Owner Admin Console to claim or sign in.',
        });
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

      const user = createUserAccount({
        email,
        fullName,
        businessName,
        password,
        role: 'user',
      });
      const token = signToken(user);
      res.status(201).json({ token, user });
    } catch (err) {
      console.error('Signup error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({
        error: 'Unable to create account right now. Please try again or contact support (6264514281).',
      });
    }
  });

  app.post('/api/auth/login', (req, res) => {
    const email = cleanEmail(req.body?.email);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!isValidEmail(email) || !password) {
      res.status(400).json({ error: 'Please enter a valid email address and password.' });
      return;
    }

    if (isAuthorizedOwnerEmail(email)) {
      const envPass = (process.env.SUPER_ADMIN_PASSCODE || '').trim();
      if (envPass.length > 0 && safeEqualHex(password, envPass)) {
        const adminUser = ensureEnvSuperAdmin(OWNER_EMAIL, envPass);
        const token = signToken(adminUser);
        res.json({ token, user: adminUser });
        return;
      }

      const ownerRecord = getUserByEmail(OWNER_EMAIL);
      if (ownerRecord) {
        const computed = hashPassword(password, ownerRecord.passwordSalt);
        if (safeEqualHex(computed, ownerRecord.passwordHash)) {
          if (ownerRecord.status === 'suspended') {
            res.status(403).json({
              error: 'This account has been suspended. Please contact support for assistance.',
            });
            return;
          }
          const user =
            ownerRecord.role === 'super_admin'
              ? getUserById(ownerRecord.id)!
              : promoteOwnerUserToSuperAdmin(ownerRecord.id)!;
          const token = signToken(user);
          res.json({ token, user });
          return;
        }
      }

      res.status(401).json({
        error:
          envPass.length > 0
            ? 'Invalid owner credentials. Sign in via Owner Admin Console with your configured SUPER_ADMIN_PASSCODE or owner password.'
            : ownerRecord
              ? 'Invalid password for owner account.'
              : 'Owner account is not set up yet. Click Owner Admin Console below to set your owner password.',
      });
      return;
    }

    const record = getUserByEmail(email);
    if (!record) {
      res.status(401).json({
        error: 'No account matched that email and password. If you are new or the server restarted, switch to Create Account.',
      });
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
    const email = cleanEmail(req.body?.email);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Valid owner email is required.' });
      return;
    }
    if (!isAuthorizedOwnerEmail(email)) {
      res.status(403).json({
        error: `Access denied. Only the verified site owner (${OWNER_NAME} · ${OWNER_EMAIL}) can claim the Owner Admin Console.`,
      });
      return;
    }
    if (hasSuperAdminAccount()) {
      res.status(409).json({ error: 'Owner Admin Console is already configured. Please sign in.' });
      return;
    }
    if (password.length < 8 || password.length > 72) {
      res.status(400).json({ error: 'Admin password must be between 8 and 72 characters.' });
      return;
    }

    const existingOwner = getUserByEmail(OWNER_EMAIL);
    if (existingOwner) {
      const computed = hashPassword(password, existingOwner.passwordSalt);
      if (!safeEqualHex(computed, existingOwner.passwordHash)) {
        res.status(409).json({
          error: 'This owner email already exists. Enter your existing account password to activate Owner Admin Console.',
        });
        return;
      }
      const promoted = promoteOwnerUserToSuperAdmin(existingOwner.id)!;
      const token = signToken(promoted);
      res.status(200).json({ token, user: promoted });
      return;
    }

    const adminUser = createUserAccount({
      email: OWNER_EMAIL,
      fullName: OWNER_NAME,
      businessName: 'Platform Owner Console',
      password,
      role: 'super_admin',
    });
    const token = signToken(adminUser);
    res.status(201).json({ token, user: adminUser });
  });

  app.post('/api/admin/login', (req, res) => {
    const email = cleanEmail(req.body?.email);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Valid owner email is required.' });
      return;
    }
    if (!isAuthorizedOwnerEmail(email)) {
      res.status(403).json({
        error: `Access denied. Owner Admin Console is restricted exclusively to ${OWNER_NAME} (${OWNER_EMAIL}).`,
      });
      return;
    }
    if (!password) {
      res.status(400).json({ error: 'Owner password is required.' });
      return;
    }

    const envPass = (process.env.SUPER_ADMIN_PASSCODE || '').trim();
    if (envPass.length > 0 && safeEqualHex(password, envPass)) {
      const adminUser = ensureEnvSuperAdmin(OWNER_EMAIL, envPass);
      const token = signToken(adminUser);
      res.json({ token, user: adminUser });
      return;
    }

    const record = getUserByEmail(OWNER_EMAIL);
    if (record && record.role === 'super_admin' && isAuthorizedOwnerEmail(record.email)) {
      const computed = hashPassword(password, record.passwordSalt);
      if (safeEqualHex(computed, record.passwordHash)) {
        const adminUser = getUserById(record.id)!;
        const token = signToken(adminUser);
        res.json({ token, user: adminUser });
        return;
      }
    }

    res.status(401).json({
      error:
        envPass.length > 0
          ? 'Invalid owner credentials. Enter the SUPER_ADMIN_PASSCODE configured in your server Secrets/environment variables (or update SUPER_ADMIN_PASSCODE in Secrets if you forgot it).'
          : !record || record.role !== 'super_admin'
            ? 'Owner Admin Console has not been claimed yet. Switch to First-Time Setup to create your owner password.'
            : 'Invalid owner password. Please check your password and try again.',
    });
  });

  app.get('/api/admin/overview', requireSuperAdmin, (_req, res) => {
    const users = adminDb.listUsers();
    const settings = getPlatformSettings();
    const tickets = adminDb.listAllSupportTickets();
    const subscriptionRequests = adminDb.listAllSubscriptionRequests();
    res.json({ users, settings, tickets, subscriptionRequests });
  });

  app.get('/api/admin/users', requireSuperAdmin, (_req, res) => {
    res.json({ users: adminDb.listUsers() });
  });

  app.patch('/api/admin/users/:userId/plan', requireSuperAdmin, (req, res) => {
    const { userId } = req.params;
    if (!isValidId(userId)) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }
    const rawPlan = cleanStr(req.body?.planId, 20) as SubscriptionPlanId;
    if (rawPlan !== 'free' && rawPlan !== 'monthly' && rawPlan !== 'yearly') {
      res.status(400).json({ error: 'Valid planId ("free", "monthly", or "yearly") is required.' });
      return;
    }
    const updated = adminDb.updateUserPlan(userId, rawPlan);
    if (!updated) {
      res.status(404).json({ error: 'User not found or protected.' });
      return;
    }
    res.json({ user: updated });
  });

  app.patch('/api/admin/subscription-requests/:requestId', requireSuperAdmin, (req, res) => {
    const { requestId } = req.params;
    if (!isValidId(requestId)) {
      res.status(400).json({ error: 'Invalid request ID.' });
      return;
    }
    const action = req.body?.action === 'approve' ? 'approve' : req.body?.action === 'reject' ? 'reject' : null;
    if (!action) {
      res.status(400).json({ error: 'Valid action ("approve" or "reject") is required.' });
      return;
    }
    const result = adminDb.resolveSubscriptionRequest(requestId, action);
    if (!result) {
      res.status(404).json({ error: 'Subscription request not found.' });
      return;
    }
    res.json(result);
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

  app.post(
    '/api/customers',
    requireUserAuth,
    requireActiveSubscription,
    (req: AuthenticatedRequest, res) => {
      const fullName = cleanStr(req.body?.fullName, 100);
      if (fullName.length < 2) {
        res.status(400).json({ error: 'Customer name must be at least 2 characters.' });
        return;
      }
      const tenant = forTenant(req.auth!.user.id);
      const plan = SUBSCRIPTION_PLANS[req.auth!.user.planId] || SUBSCRIPTION_PLANS.free;
      const existingCustomers = tenant.listCustomers();
      if (plan.maxCustomers !== null && existingCustomers.length >= plan.maxCustomers) {
        res.status(403).json({
          error: `Your ${plan.name} supports up to ${plan.maxCustomers} customer records. Upgrade to Monthly ($13/mo) or Yearly ($116/yr) in Plans for unlimited customers.`,
        });
        return;
      }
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
    }
  );

  app.patch(
    '/api/customers/:id',
    requireUserAuth,
    requireActiveSubscription,
    (req: AuthenticatedRequest, res) => {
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
    }
  );

  app.delete(
    '/api/customers/:id',
    requireUserAuth,
    requireActiveSubscription,
    (req: AuthenticatedRequest, res) => {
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
    }
  );

  // --- B. SUBSCRIPTION PLANS & BILLING (Per-User) ---
  app.get('/api/studio/subscription', requireUserAuth, (req: AuthenticatedRequest, res) => {
    const freshUser = getUserById(req.auth!.user.id) || req.auth!.user;
    const tenant = forTenant(freshUser.id);
    const { checkoutConfigured } = getRazorpayConfig();
    res.json({
      user: freshUser,
      plans: Object.values(SUBSCRIPTION_PLANS),
      usage: {
        batchesCount: tenant.listBatches().length,
        customersCount: tenant.listCustomers().length,
      },
      requests: tenant.listSubscriptionRequests(),
      transactions: tenant.listPaymentTransactions(),
      razorpayConfigured: checkoutConfigured,
    });
  });

  app.post(
    '/api/payments/razorpay/create-order',
    requireUserAuth,
    async (req: AuthenticatedRequest, res) => {
      const { keyId, keySecret, checkoutConfigured } = getRazorpayConfig();
      if (!checkoutConfigured) {
        res.status(503).json({
          error:
            'Razorpay online checkout is not configured on the server yet. Use the manual payment reference option or call 6264514281.',
          code: 'RAZORPAY_NOT_CONFIGURED',
        });
        return;
      }

      const rawPlan = cleanStr(req.body?.planId, 20);
      if (rawPlan !== 'monthly' && rawPlan !== 'yearly') {
        res.status(400).json({ error: 'Valid planId ("monthly" or "yearly") is required.' });
        return;
      }
      const planId: 'monthly' | 'yearly' = rawPlan;
      const amount = RAZORPAY_PLAN_PRICING_CENTS[planId];
      const currency = 'USD' as const;
      const receipt = `cc_${planId}_${crypto.randomBytes(6).toString('hex')}`;
      const authHeader = Buffer.from(`${keyId}:${keySecret}`, 'utf8').toString('base64');

      try {
        const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
          method: 'POST',
          headers: {
            Authorization: `Basic ${authHeader}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount,
            currency,
            receipt,
            notes: {
              userId: req.auth!.user.id,
              planId,
              email: req.auth!.user.email,
            },
          }),
        });

        const rzpBody = (await rzpRes.json().catch(() => ({}))) as {
          id?: string;
          amount?: number;
          currency?: string;
          error?: { description?: string };
        };

        if (!rzpRes.ok || !rzpBody.id) {
          res.status(502).json({
            error:
              rzpBody?.error?.description ||
              'Unable to create Razorpay checkout order. Please try again or call 6264514281.',
          });
          return;
        }

        const tenant = forTenant(req.auth!.user.id);
        tenant.createRazorpayOrderRecord({
          planId,
          razorpayOrderId: rzpBody.id,
          amountCents: amount,
          currency,
        });

        res.json({
          keyId,
          orderId: rzpBody.id,
          amount,
          currency,
          plan: planId,
        });
      } catch {
        res.status(502).json({
          error: 'Network error reaching Razorpay. Please try again or use manual upgrade.',
        });
      }
    }
  );

  app.post('/api/payments/razorpay/verify', requireUserAuth, (req: AuthenticatedRequest, res) => {
    const { keySecret } = getRazorpayConfig();
    if (!keySecret) {
      res.status(503).json({
        error: 'Razorpay verification is not configured on the server.',
        code: 'RAZORPAY_NOT_CONFIGURED',
      });
      return;
    }

    const orderId = cleanStr(req.body?.razorpay_order_id, 80);
    const paymentId = cleanStr(req.body?.razorpay_payment_id, 80);
    const signature = cleanStr(req.body?.razorpay_signature, 200).toLowerCase();

    if (!orderId || !paymentId || !signature) {
      res.status(400).json({ error: 'Missing Razorpay payment verification fields.' });
      return;
    }

    const tenant = forTenant(req.auth!.user.id);
    const orderRecord = tenant.getPaymentTransactionByOrderId(orderId);
    if (!orderRecord) {
      res.status(404).json({ error: 'Order not found for your account.' });
      return;
    }

    const expectedSignature = crypto
      .createHmac('sha256', keySecret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    if (!safeEqualHex(signature, expectedSignature)) {
      res.status(400).json({ error: 'Invalid payment signature. Plan activation rejected.' });
      return;
    }

    const result = markRazorpayPaymentCapturedAndActivate({
      orderId,
      userId: req.auth!.user.id,
      paymentId,
      signature,
      verifiedVia: 'checkout',
      expectedAmountCents: RAZORPAY_PLAN_PRICING_CENTS[orderRecord.planId],
      expectedCurrency: 'USD',
    });

    if (result.status === 'not_found') {
      res.status(404).json({ error: 'Order not found for your account.' });
      return;
    }
    if (result.status === 'amount_mismatch') {
      res.status(400).json({ error: 'Order amount verification failed.' });
      return;
    }

    const planName = SUBSCRIPTION_PLANS[orderRecord.planId]?.name || orderRecord.planId;
    res.json({
      ok: true,
      alreadyProcessed: result.status === 'already_captured',
      user: result.user,
      transaction: result.transaction,
      message: `${planName} activated! Your workspace is now unlocked.`,
    });
  });

  app.post('/api/studio/subscription/select', requireUserAuth, (req: AuthenticatedRequest, res) => {
    const requestedPlan = cleanStr(req.body?.planId, 20) as SubscriptionPlanId;
    const rawMode = cleanStr(req.body?.mode, 20);
    if (rawMode === 'trial') {
      res.status(400).json({
        error:
          'Every new account includes one 1-day (24-hour) free trial at registration. Subscribe to Monthly ($13/mo) or Yearly ($116/yr) to continue.',
      });
      return;
    }
    const mode = rawMode === 'downgrade' ? 'downgrade' : 'request';
    if (requestedPlan !== 'free' && requestedPlan !== 'monthly' && requestedPlan !== 'yearly') {
      res.status(400).json({
        error: 'Select a valid plan: 1-Day Trial, Monthly ($13/mo), or Yearly ($116/yr).',
      });
      return;
    }

    const tenant = forTenant(req.auth!.user.id);

    if (requestedPlan === 'free' || mode === 'downgrade') {
      const updatedUser = tenant.activatePlanDirectly('free');
      res.json({
        user: updatedUser,
        message: 'Switched account back to the default trial tier.',
      });
      return;
    }

    const paymentReference = cleanStr(req.body?.paymentReference, 80);
    const notes = cleanStr(req.body?.notes, 300);
    if (paymentReference.length < 3) {
      res.status(400).json({
        error: 'Please enter a valid payment / transaction reference number to submit your upgrade.',
      });
      return;
    }

    const planInfo = SUBSCRIPTION_PLANS[requestedPlan];
    const requestRecord = tenant.createSubscriptionRequest({
      requestedPlan,
      amountUsd: planInfo.priceUsd,
      paymentReference,
      notes,
    });
    const updatedUser = getUserById(req.auth!.user.id)!;
    res.status(201).json({
      user: updatedUser,
      request: requestRecord,
      message: `${planInfo.name} ($${planInfo.priceUsd}) upgrade request submitted. Admin approval or helpline verification activates your subscription.`,
    });
  });

  // --- C. ID CARD STUDIO BATCHES & STUDENTS (Strictly Per-User) ---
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

  app.post(
    '/api/studio/batches',
    requireUserAuth,
    requireActiveSubscription,
    (req: AuthenticatedRequest, res) => {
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
      const plan = SUBSCRIPTION_PLANS[req.auth!.user.planId] || SUBSCRIPTION_PLANS.free;
      const existingBatches = tenant.listBatches();
      if (plan.maxBatches !== null && existingBatches.length >= plan.maxBatches) {
        res.status(403).json({
          error: `Your ${plan.name} supports up to ${plan.maxBatches} school batches. Upgrade to Monthly ($13/mo) or Yearly ($116/yr) in Plans to create more.`,
        });
        return;
      }

      const batch = tenant.createBatch({
        schoolName,
        batchName,
        academicYear,
        teacherInstructions,
      });
      res.status(201).json({ batch });
    }
  );

  app.patch(
    '/api/studio/batches/:batchId',
    requireUserAuth,
    requireActiveSubscription,
    (req: AuthenticatedRequest, res) => {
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
    }
  );

  app.delete(
    '/api/studio/batches/:batchId',
    requireUserAuth,
    requireActiveSubscription,
    (req: AuthenticatedRequest, res) => {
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
    }
  );

  app.post(
    '/api/studio/batches/:batchId/students',
    requireUserAuth,
    requireActiveSubscription,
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
    requireActiveSubscription,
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
    requireActiveSubscription,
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
    requireActiveSubscription,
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
    requireActiveSubscription,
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

  // --- D. FULL USER-SCOPED BACKUP & RESTORE ---
  app.get('/api/studio/backup', requireUserAuth, (req: AuthenticatedRequest, res) => {
    const freshUser = getUserById(req.auth!.user.id) || req.auth!.user;
    const tenant = forTenant(freshUser.id);
    const { payload, lastBackupAt } = tenant.exportBackup(freshUser);
    res.json({ backup: payload, lastBackupAt });
  });

  app.post(
    '/api/studio/backup/restore',
    requireUserAuth,
    requireActiveSubscription,
    (req: AuthenticatedRequest, res) => {
      const mode =
        req.body?.mode === 'replace' ? 'replace' : req.body?.mode === 'merge' ? 'merge' : null;
      if (!mode) {
        res.status(400).json({ error: 'Specify restore mode ("merge" or "replace").' });
        return;
      }

      const source =
        req.body?.backup && typeof req.body.backup === 'object'
          ? (req.body.backup as Record<string, unknown>)
          : (req.body as Record<string, unknown>);

      const rawCustomers = source?.customers;
      const rawBatches = source?.batches;

      if (!Array.isArray(rawCustomers) && !Array.isArray(rawBatches)) {
        res.status(400).json({
          error: 'Invalid backup file structure. Expected customers and/or batches arrays.',
        });
        return;
      }

      const customerList = Array.isArray(rawCustomers) ? rawCustomers : [];
      const batchList = Array.isArray(rawBatches) ? rawBatches : [];

      if (customerList.length > 2000) {
        res.status(400).json({ error: 'Backup contains too many customers (max 2000).' });
        return;
      }
      if (batchList.length > 200) {
        res.status(400).json({ error: 'Backup contains too many batches (max 200).' });
        return;
      }

      const safeCustomers: Array<{
        fullName: string;
        email: string;
        phone: string;
        company: string;
        address: string;
        notes: string;
        status: 'active' | 'inactive';
      }> = [];

      for (const raw of customerList) {
        if (!raw || typeof raw !== 'object') continue;
        const rec = raw as Record<string, unknown>;
        const fullName = cleanStr(rec.fullName, 100);
        if (fullName.length < 2) continue;
        safeCustomers.push({
          fullName,
          email: cleanStr(rec.email, 120),
          phone: cleanStr(rec.phone, 36),
          company: cleanStr(rec.company, 100),
          address: cleanStr(rec.address, 200),
          notes: cleanStr(rec.notes, 500),
          status: rec.status === 'inactive' ? 'inactive' : 'active',
        });
      }

      const safeBatches: Array<{
        schoolName: string;
        batchName: string;
        academicYear: string;
        formPaused: boolean;
        teacherInstructions: string;
        formFields: FormFieldsConfig;
        template: CardTemplateConfig;
        students: Omit<StudentRecord, 'id' | 'updatedAt'>[];
      }> = [];

      for (const raw of batchList) {
        if (!raw || typeof raw !== 'object') continue;
        const rec = raw as Record<string, unknown>;
        const schoolName = cleanStr(rec.schoolName, 100);
        if (schoolName.length < 2) continue;
        const batchName = cleanStr(rec.batchName, 100) || 'Restored ID Batch';
        const academicYear = cleanStr(rec.academicYear, 30) || '2026–2027';
        const formPaused = Boolean(rec.formPaused);
        const teacherInstructions =
          cleanStr(rec.teacherInstructions, 400) ||
          'Please enter accurate student details and upload or capture a clear front-facing portrait photo.';

        const rawFf =
          rec.formFields && typeof rec.formFields === 'object'
            ? (rec.formFields as Partial<FormFieldsConfig>)
            : {};
        const formFields: FormFieldsConfig = {
          requirePhoto: Boolean(rawFf.requirePhoto),
          showFamilyNames:
            rawFf.showFamilyNames !== undefined ? Boolean(rawFf.showFamilyNames) : true,
          showDob: rawFf.showDob !== undefined ? Boolean(rawFf.showDob) : true,
          showBloodGroup:
            rawFf.showBloodGroup !== undefined ? Boolean(rawFf.showBloodGroup) : true,
          showPhone: rawFf.showPhone !== undefined ? Boolean(rawFf.showPhone) : true,
          showAddress: rawFf.showAddress !== undefined ? Boolean(rawFf.showAddress) : true,
        };

        const rawTpl =
          rec.template && typeof rec.template === 'object'
            ? (rec.template as CardTemplateConfig)
            : createDefaultTemplate(schoolName);
        const defTpl = createDefaultTemplate(schoolName);
        const mergedTpl: CardTemplateConfig = {
          ...defTpl,
          ...rawTpl,
          header: { ...defTpl.header, ...(rawTpl.header || {}) },
          footer: { ...defTpl.footer, ...(rawTpl.footer || {}) },
          background: { ...defTpl.background, ...(rawTpl.background || {}) },
          copyright: { ...defTpl.copyright, ...(rawTpl.copyright || {}) },
          photo: { ...defTpl.photo, ...(rawTpl.photo || {}) },
          qrCode: { ...defTpl.qrCode, ...(rawTpl.qrCode || {}) },
          fieldLabels: { ...defTpl.fieldLabels, ...(rawTpl.fieldLabels || {}) },
          elements: { ...defTpl.elements, ...(rawTpl.elements || {}) },
        };
        const template = sanitizeTemplateAssets(mergedTpl);

        const rawStudents = Array.isArray(rec.students) ? rec.students.slice(0, 2000) : [];
        const students: Omit<StudentRecord, 'id' | 'updatedAt'>[] = [];
        for (const stRaw of rawStudents) {
          if (!stRaw || typeof stRaw !== 'object') continue;
          const parsedSt = sanitizeStudentInput(stRaw as Record<string, unknown>);
          if (parsedSt.ok) {
            students.push(parsedSt.data);
          }
        }

        safeBatches.push({
          schoolName,
          batchName,
          academicYear,
          formPaused,
          teacherInstructions,
          formFields,
          template,
          students,
        });
      }

      if (safeCustomers.length === 0 && safeBatches.length === 0) {
        res.status(400).json({
          error: 'No valid customer or batch records found inside the backup file.',
        });
        return;
      }

      const tenant = forTenant(req.auth!.user.id);
      const summary = tenant.restoreBackup({
        mode,
        customers: safeCustomers,
        batches: safeBatches,
      });
      res.json(summary);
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
    if (!isBatchOwnerSubscriptionActive(owner.userId)) {
      res.status(403).json({
        error:
          'This Teacher Intake link is inactive because the studio 1-day trial or subscription has expired. Support helpline: 6264514281.',
        code: 'TRIAL_EXPIRED',
      });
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
    if (!isBatchOwnerSubscriptionActive(owner.userId)) {
      res.status(403).json({
        error:
          'This Teacher Intake link is inactive because the studio 1-day trial or subscription has expired. Support helpline: 6264514281.',
        code: 'TRIAL_EXPIRED',
      });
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
    if (!isBatchOwnerSubscriptionActive(owner.userId)) {
      res.status(403).json({
        error:
          'This Teacher Intake link is inactive because the studio 1-day trial or subscription has expired. Support helpline: 6264514281.',
        code: 'TRIAL_EXPIRED',
      });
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
    if (!isBatchOwnerSubscriptionActive(owner.userId)) {
      res.status(403).json({
        error:
          'This Teacher Intake link is inactive because the studio 1-day trial or subscription has expired. Support helpline: 6264514281.',
        code: 'TRIAL_EXPIRED',
      });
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

  // --- G. CUSTOMER SUPPORT TICKETS (User-Scoped + Public Submission + Google Sheets) ---
  const VALID_CATEGORIES = new Set<SupportCategory>([
    'portal_help',
    'card_design',
    'bulk_import',
    'print_export',
    'billing_account',
    'other',
  ]);
  const CATEGORY_LABELS: Record<SupportCategory, string> = {
    portal_help: 'Teacher Form & Photo Help',
    card_design: 'ID Card Layout & Design',
    bulk_import: 'Excel / ZIP Bulk Import',
    print_export: '300-DPI Print / PDF Export',
    billing_account: 'Account, Sign Up & Subscription ($13/$116)',
    other: 'General / Other Issue',
  };
  const VALID_STATUSES = new Set<SupportTicketStatus>(['open', 'in_progress', 'resolved']);
  const VALID_SOURCES = new Set<SupportSource>(['studio', 'teacher_portal', 'login_gate']);

  function getSafeSupportSheetWebhookUrl(): string | null {
    const raw = (process.env.SUPPORT_SHEET_WEBHOOK_URL || '').trim();
    if (!raw) return null;
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== 'https:') return null;
      const host = parsed.hostname.toLowerCase();
      const allowedHost =
        host === 'script.google.com' || host === 'script.googleusercontent.com';
      if (!allowedHost) return null;
      if (!parsed.pathname.startsWith('/macros/')) return null;
      return parsed.toString();
    } catch {
      return null;
    }
  }

  async function forwardSupportTicketToGoogleSheet(payload: {
    timestamp: string;
    ticketId: string;
    name: string;
    email: string;
    studioName: string;
    phone: string;
    category: string;
    message: string;
    pageUrl: string;
    status: string;
  }): Promise<boolean> {
    const webhookUrl = getSafeSupportSheetWebhookUrl();
    if (!webhookUrl) return false;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const resp = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        redirect: 'follow',
        signal: controller.signal,
      });
      if (!resp.ok) {
        console.warn(`Support sheet webhook returned HTTP ${resp.status}`);
        return false;
      }
      return true;
    } catch (err) {
      console.warn(
        'Support sheet webhook unreachable:',
        err instanceof Error ? err.message : 'unknown error'
      );
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  async function handleCreateSupportTicket(req: AuthenticatedRequest, res: Response): Promise<void> {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const name = cleanStr(body.name ?? body.requesterName, 80);
    const emailRaw = cleanEmail(body.email);
    const phoneRaw = cleanStr(body.phone, 40);
    const legacyPhoneOrEmail = cleanStr(body.phoneOrEmail, 80);
    const message = cleanStr(body.message, 1200);
    const rawCategory = cleanStr(body.category, 40) as SupportCategory;
    const rawSource = cleanStr(body.source, 40) as SupportSource;
    const shareToken = cleanStr(body.shareToken, 64);
    const pageUrl = cleanStr(body.pageUrl, 240);

    if (name.length < 2) {
      res.status(400).json({ error: 'Please enter your name (at least 2 characters).' });
      return;
    }

    if (emailRaw && !isValidEmail(emailRaw)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    const combinedContact = [emailRaw, phoneRaw].filter(Boolean).join(' · ') || legacyPhoneOrEmail;
    if (combinedContact.length < 5) {
      res.status(400).json({
        error: 'Please enter your email address and phone/WhatsApp number.',
      });
      return;
    }
    if (message.length < 5) {
      res.status(400).json({ error: 'Please describe your issue (at least 5 characters).' });
      return;
    }

    const category: SupportCategory = VALID_CATEGORIES.has(rawCategory) ? rawCategory : 'other';
    const categoryLabel = CATEGORY_LABELS[category];
    const source: SupportSource = VALID_SOURCES.has(rawSource) ? rawSource : 'studio';
    const subject =
      cleanStr(body.subject, 120) ||
      `${categoryLabel}: ${message.replace(/\s+/g, ' ').slice(0, 64)}`;

    let userId: string | null = null;
    let studioName = cleanStr(body.studioName ?? body.schoolName, 100) || 'General Inquiry';
    let resolvedEmail = emailRaw;

    const verified = verifyBearerToken(extractBearer(req));
    if (verified) {
      userId = verified.user.id;
      if (!resolvedEmail) resolvedEmail = verified.user.email;
      if (studioName === 'General Inquiry' && verified.user.businessName) {
        studioName = verified.user.businessName;
      }
    } else if (source === 'teacher_portal' && isValidShareToken(shareToken)) {
      const owner = findBatchOwnerByShareToken(shareToken);
      if (owner) {
        userId = owner.userId;
        const b = forTenant(owner.userId).getBatch(owner.batchId);
        if (b) studioName = b.schoolName;
      }
    }

    const ticket = createSupportTicketRecord({
      userId,
      source,
      schoolName: studioName,
      requesterName: name,
      phoneOrEmail: combinedContact.slice(0, 80),
      category,
      subject,
      message,
    });

    const sheetSynced = await forwardSupportTicketToGoogleSheet({
      timestamp: ticket.createdAt,
      ticketId: ticket.ticketCode,
      name,
      email: resolvedEmail || legacyPhoneOrEmail,
      studioName,
      phone: phoneRaw || legacyPhoneOrEmail,
      category: categoryLabel,
      message,
      pageUrl,
      status: ticket.status,
    });

    const supportPhone = getPlatformSettings().supportPhone || SUPPORT_PHONE;
    res.status(201).json({
      ok: true,
      ticketId: ticket.ticketCode,
      sheetSynced,
      supportPhone,
      confirmation: `Support request received (Ticket ${ticket.ticketCode}). For urgent help, call ${supportPhone}.`,
      ticket: {
        id: ticket.id,
        ticketCode: ticket.ticketCode,
        status: ticket.status,
        createdAt: ticket.createdAt,
      },
    });
  }

  app.post('/api/support/ticket', handleCreateSupportTicket);
  app.post('/api/support/tickets', handleCreateSupportTicket);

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

  // Explicit JSON 404 for unknown /api/* routes so SPA fallback never returns HTML
  app.all('/api/*', (_req, res) => {
    res.status(404).type('application/json').json({ error: 'API endpoint not found.' });
  });

  // Explicit JSON error handler for /api/* (malformed JSON, payload limit, or unexpected exceptions)
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api')) {
      next(err);
      return;
    }
    if (res.headersSent) {
      next(err);
      return;
    }
    const statusErr = err as { status?: number; statusCode?: number; type?: string; message?: string };
    if (statusErr?.type === 'entity.parse.failed' || err instanceof SyntaxError) {
      res.status(400).type('application/json').json({ error: 'Invalid JSON request body.' });
      return;
    }
    if (statusErr?.type === 'entity.too.large') {
      res.status(413).type('application/json').json({ error: 'Request payload exceeds size limit.' });
      return;
    }
    const code =
      typeof statusErr?.status === 'number' && statusErr.status >= 400 && statusErr.status < 600
        ? statusErr.status
        : 500;
    res
      .status(code)
      .type('application/json')
      .json({ error: code >= 500 ? 'Internal server error.' : statusErr?.message || 'Request failed.' });
  });

  return app;
}
