import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { createDefaultTemplate, createSeedBatches } from './src/defaults';
import {
  CardTemplateConfig,
  FormFieldsConfig,
  SchoolBatch,
  StudentRecord,
} from './src/types';

dotenv.config();

const PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_FILE = path.resolve(DATA_DIR, 'studio-store.json');
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours

interface StudioAuthRecord {
  studioName: string;
  salt: string;
  passcodeHash: string;
}

interface StoreData {
  studioAuth: StudioAuthRecord | null;
  batches: SchoolBatch[];
}

function normalizeBatch(b: SchoolBatch): SchoolBatch {
  const def = createDefaultTemplate(b.schoolName || 'School ID Card');
  const tpl = b.template || def;
  const mergedElements = { ...def.elements, ...(tpl.elements || {}) };
  return {
    ...b,
    formFields: {
      requirePhoto: Boolean(b.formFields?.requirePhoto),
      showFamilyNames: b.formFields?.showFamilyNames ?? true,
      showDob: b.formFields?.showDob ?? true,
      showBloodGroup: b.formFields?.showBloodGroup ?? true,
      showPhone: b.formFields?.showPhone ?? true,
      showAddress: b.formFields?.showAddress ?? true,
    },
    template: {
      ...def,
      ...tpl,
      language: tpl.language || 'en',
      header: { ...def.header, ...(tpl.header || {}) },
      footer: { ...def.footer, ...(tpl.footer || {}) },
      background: { ...def.background, ...(tpl.background || {}) },
      copyright: { ...def.copyright, ...(tpl.copyright || {}) },
      photo: { ...def.photo, ...(tpl.photo || {}) },
      qrCode: { ...def.qrCode, ...(tpl.qrCode || {}) },
      fieldLabels: { ...def.fieldLabels, ...(tpl.fieldLabels || {}) },
      elements: mergedElements,
    },
    students: Array.isArray(b.students)
      ? b.students.map((s) => ({
          ...s,
          fatherName: s.fatherName || '',
          motherName: s.motherName || '',
        }))
      : [],
  };
}

function ensureStore(): StoreData {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_FILE)) {
    const initial: StoreData = {
      studioAuth: null,
      batches: createSeedBatches(),
    };
    fs.writeFileSync(STORE_FILE, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(STORE_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as StoreData;
    if (!Array.isArray(parsed.batches)) {
      parsed.batches = createSeedBatches();
    } else {
      parsed.batches = parsed.batches.map(normalizeBatch);
    }
    return parsed;
  } catch {
    const fallback: StoreData = {
      studioAuth: null,
      batches: createSeedBatches(),
    };
    fs.writeFileSync(STORE_FILE, JSON.stringify(fallback, null, 2), 'utf-8');
    return fallback;
  }
}

let storeCache: StoreData = ensureStore();

function saveStore(next: StoreData): void {
  storeCache = next;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tempPath = `${STORE_FILE}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(next, null, 2), 'utf-8');
  fs.renameSync(tempPath, STORE_FILE);
}

function hashPasscode(passcode: string, salt: string): string {
  return crypto.scryptSync(passcode, salt, 64).toString('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signSessionToken(): string {
  const issuedAt = Date.now().toString();
  const nonce = crypto.randomBytes(16).toString('hex');
  const payload = `${issuedAt}.${nonce}`;
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string | undefined): boolean {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [issuedAtStr, nonce, sig] = parts;
  if (!issuedAtStr || !nonce || !sig) return false;
  const issuedAt = Number(issuedAtStr);
  if (!Number.isFinite(issuedAt) || Date.now() - issuedAt > SESSION_TTL_MS) {
    return false;
  }
  const expected = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`${issuedAtStr}.${nonce}`)
    .digest('hex');
  return safeEqualHex(sig, expected);
}

function getEnvPasscode(): string {
  return (process.env.STUDIO_PASSCODE || '').trim();
}

function getAuthMode(): 'env_locked' | 'needs_claim' | 'locked' {
  if (getEnvPasscode().length > 0) return 'env_locked';
  if (!storeCache.studioAuth) return 'needs_claim';
  return 'locked';
}

function extractBearer(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return undefined;
  if (!header.startsWith('Bearer ')) return undefined;
  return header.slice(7).trim();
}

function requireStudioAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearer(req);
  if (!verifySessionToken(token)) {
    res.status(401).json({ error: 'Studio session required. Please unlock the studio.' });
    return;
  }
  next();
}

function cleanStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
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

function isValidShareToken(token: string): boolean {
  return /^[a-zA-Z0-9_-]{6,64}$/.test(token);
}

function isValidId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{2,80}$/.test(id);
}

function sanitizeStudentInput(body: Record<string, unknown>): {
  ok: true;
  data: Omit<StudentRecord, 'id' | 'updatedAt'>;
} | { ok: false; error: string } {
  const fullName = cleanStr(body.fullName, 100);
  const className = cleanStr(body.className, 60);
  const rollNumber = cleanStr(body.rollNumber, 40) || `ID-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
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

  // --- Auth Status & Studio Unlock ---
  app.get('/api/auth/status', (req, res) => {
    const mode = getAuthMode();
    const token = extractBearer(req);
    const authenticated = verifySessionToken(token);
    res.json({
      mode,
      authenticated,
      studioName: storeCache.studioAuth?.studioName || 'CardCraft Studio',
    });
  });

  app.post('/api/auth/claim', (req, res) => {
    const mode = getAuthMode();
    if (mode !== 'needs_claim') {
      res.status(409).json({ error: 'Studio passcode is already configured.' });
      return;
    }
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    const studioName = cleanStr(req.body?.studioName, 80) || 'CardCraft Studio';
    if (passcode.length < 4 || passcode.length > 64) {
      res.status(400).json({ error: 'Passcode must be between 4 and 64 characters.' });
      return;
    }
    const salt = crypto.randomBytes(16).toString('hex');
    const passcodeHash = hashPasscode(passcode, salt);
    saveStore({
      ...storeCache,
      studioAuth: { studioName, salt, passcodeHash },
    });
    const token = signSessionToken();
    res.json({ token, studioName, mode: 'locked' });
  });

  app.post('/api/auth/login', (req, res) => {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (!passcode) {
      res.status(400).json({ error: 'Passcode is required.' });
      return;
    }
    const envPass = getEnvPasscode();
    if (envPass.length > 0) {
      if (!safeEqualHex(passcode, envPass)) {
        res.status(401).json({ error: 'Invalid studio passcode.' });
        return;
      }
      const token = signSessionToken();
      res.json({
        token,
        studioName: storeCache.studioAuth?.studioName || 'CardCraft Studio',
      });
      return;
    }

    if (!storeCache.studioAuth) {
      res.status(400).json({ error: 'Studio passcode has not been claimed yet.' });
      return;
    }
    const computed = hashPasscode(passcode, storeCache.studioAuth.salt);
    if (!safeEqualHex(computed, storeCache.studioAuth.passcodeHash)) {
      res.status(401).json({ error: 'Invalid studio passcode.' });
      return;
    }
    const token = signSessionToken();
    res.json({
      token,
      studioName: storeCache.studioAuth.studioName,
    });
  });

  // --- Protected Editor Studio API (/api/studio/*) ---
  app.get('/api/studio/batches', requireStudioAuth, (_req, res) => {
    res.json({ batches: storeCache.batches });
  });

  app.post('/api/studio/batches', requireStudioAuth, (req, res) => {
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

    const now = new Date().toISOString();
    const slug = schoolName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 20);
    const shareToken = `${slug || 'school'}-${crypto.randomBytes(5).toString('hex')}`;

    const newBatch: SchoolBatch = {
      id: `batch_${crypto.randomBytes(6).toString('hex')}`,
      schoolName,
      batchName,
      academicYear,
      shareToken,
      formPaused: false,
      teacherInstructions,
      formFields: {
        requirePhoto: false,
        showFamilyNames: true,
        showDob: true,
        showBloodGroup: true,
        showPhone: true,
        showAddress: true,
      },
      template: createDefaultTemplate(schoolName),
      students: [],
      createdAt: now,
      updatedAt: now,
    };

    saveStore({
      ...storeCache,
      batches: [newBatch, ...storeCache.batches],
    });
    res.status(201).json({ batch: newBatch });
  });

  app.patch('/api/studio/batches/:batchId', requireStudioAuth, (req, res) => {
    const { batchId } = req.params;
    if (!isValidId(batchId)) {
      res.status(400).json({ error: 'Invalid batch ID.' });
      return;
    }
    const idx = storeCache.batches.findIndex((b) => b.id === batchId);
    if (idx === -1) {
      res.status(404).json({ error: 'Batch not found.' });
      return;
    }
    const current = storeCache.batches[idx];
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
              showFamilyNames: ff.showFamilyNames !== undefined ? Boolean(ff.showFamilyNames) : current.formFields.showFamilyNames,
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

    const updatedBatches = [...storeCache.batches];
    updatedBatches[idx] = next;
    saveStore({ ...storeCache, batches: updatedBatches });
    res.json({ batch: next });
  });

  app.delete('/api/studio/batches/:batchId', requireStudioAuth, (req, res) => {
    const { batchId } = req.params;
    if (!isValidId(batchId)) {
      res.status(400).json({ error: 'Invalid batch ID.' });
      return;
    }
    const filtered = storeCache.batches.filter((b) => b.id !== batchId);
    if (filtered.length === storeCache.batches.length) {
      res.status(404).json({ error: 'Batch not found.' });
      return;
    }
    saveStore({ ...storeCache, batches: filtered });
    res.json({ ok: true });
  });

  app.post('/api/studio/batches/:batchId/students', requireStudioAuth, (req, res) => {
    const { batchId } = req.params;
    if (!isValidId(batchId)) {
      res.status(400).json({ error: 'Invalid batch ID.' });
      return;
    }
    const idx = storeCache.batches.findIndex((b) => b.id === batchId);
    if (idx === -1) {
      res.status(404).json({ error: 'Batch not found.' });
      return;
    }
    const parsed = sanitizeStudentInput(req.body || {});
    if (parsed.ok === false) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    const student: StudentRecord = {
      id: `stu_${crypto.randomBytes(6).toString('hex')}`,
      ...parsed.data,
      updatedAt: new Date().toISOString(),
    };
    const updatedBatches = [...storeCache.batches];
    updatedBatches[idx] = {
      ...updatedBatches[idx],
      students: [student, ...updatedBatches[idx].students],
      updatedAt: new Date().toISOString(),
    };
    saveStore({ ...storeCache, batches: updatedBatches });
    res.status(201).json({ student });
  });

  // Bulk import students (Excel / CSV / Teacher JSON files) + Photo ZIP matching
  app.post('/api/studio/batches/:batchId/students/bulk', requireStudioAuth, (req, res) => {
    const { batchId } = req.params;
    if (!isValidId(batchId)) {
      res.status(400).json({ error: 'Invalid batch ID.' });
      return;
    }
    const idx = storeCache.batches.findIndex((b) => b.id === batchId);
    if (idx === -1) {
      res.status(404).json({ error: 'Batch not found.' });
      return;
    }
    const incoming = req.body?.students;
    if (!Array.isArray(incoming) || incoming.length === 0 || incoming.length > 1000) {
      res.status(400).json({ error: 'Provide between 1 and 1000 student entries.' });
      return;
    }

    const existing = [...storeCache.batches[idx].students];
    const byRoll = new Map<string, number>();
    existing.forEach((s, i) => byRoll.set(s.rollNumber.toLowerCase(), i));

    let added = 0;
    let updated = 0;
    let skipped = 0;
    const now = new Date().toISOString();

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
      const matchIdx = byRoll.get(key);
      if (matchIdx !== undefined) {
        existing[matchIdx] = {
          ...existing[matchIdx],
          ...parsed.data,
          photoUrl: parsed.data.photoUrl || existing[matchIdx].photoUrl,
          updatedAt: now,
        };
        updated++;
      } else {
        const stu: StudentRecord = {
          id: `stu_${crypto.randomBytes(6).toString('hex')}`,
          ...parsed.data,
          updatedAt: now,
        };
        existing.unshift(stu);
        byRoll.set(key, 0);
        added++;
      }
    }

    const updatedBatches = [...storeCache.batches];
    updatedBatches[idx] = {
      ...updatedBatches[idx],
      students: existing,
      updatedAt: now,
    };
    saveStore({ ...storeCache, batches: updatedBatches });
    res.json({ added, updated, skipped, batch: updatedBatches[idx] });
  });

  // Match photos by rollNumber onto existing batch students
  app.post('/api/studio/batches/:batchId/photos', requireStudioAuth, (req, res) => {
    const { batchId } = req.params;
    if (!isValidId(batchId)) {
      res.status(400).json({ error: 'Invalid batch ID.' });
      return;
    }
    const idx = storeCache.batches.findIndex((b) => b.id === batchId);
    if (idx === -1) {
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
    const now = new Date().toISOString();
    const nextStudents = storeCache.batches[idx].students.map((st) => {
      const hit = photoMap.get(st.rollNumber.toLowerCase());
      if (hit) {
        matched++;
        return { ...st, photoUrl: hit, updatedAt: now };
      }
      return st;
    });
    const updatedBatches = [...storeCache.batches];
    updatedBatches[idx] = {
      ...updatedBatches[idx],
      students: nextStudents,
      updatedAt: now,
    };
    saveStore({ ...storeCache, batches: updatedBatches });
    res.json({ matched, batch: updatedBatches[idx] });
  });

  app.patch('/api/studio/batches/:batchId/students/:studentId', requireStudioAuth, (req, res) => {
    const { batchId, studentId } = req.params;
    if (!isValidId(batchId) || !isValidId(studentId)) {
      res.status(400).json({ error: 'Invalid identifier.' });
      return;
    }
    const bIdx = storeCache.batches.findIndex((b) => b.id === batchId);
    if (bIdx === -1) {
      res.status(404).json({ error: 'Batch not found.' });
      return;
    }
    const batch = storeCache.batches[bIdx];
    const sIdx = batch.students.findIndex((s) => s.id === studentId);
    if (sIdx === -1) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    const parsed = sanitizeStudentInput(req.body || {});
    if (parsed.ok === false) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    const updatedStudent: StudentRecord = {
      ...batch.students[sIdx],
      ...parsed.data,
      updatedAt: new Date().toISOString(),
    };
    const updatedStudents = [...batch.students];
    updatedStudents[sIdx] = updatedStudent;
    const updatedBatches = [...storeCache.batches];
    updatedBatches[bIdx] = {
      ...batch,
      students: updatedStudents,
      updatedAt: new Date().toISOString(),
    };
    saveStore({ ...storeCache, batches: updatedBatches });
    res.json({ student: updatedStudent });
  });

  app.delete('/api/studio/batches/:batchId/students/:studentId', requireStudioAuth, (req, res) => {
    const { batchId, studentId } = req.params;
    if (!isValidId(batchId) || !isValidId(studentId)) {
      res.status(400).json({ error: 'Invalid identifier.' });
      return;
    }
    const bIdx = storeCache.batches.findIndex((b) => b.id === batchId);
    if (bIdx === -1) {
      res.status(404).json({ error: 'Batch not found.' });
      return;
    }
    const batch = storeCache.batches[bIdx];
    const nextStudents = batch.students.filter((s) => s.id !== studentId);
    if (nextStudents.length === batch.students.length) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    const updatedBatches = [...storeCache.batches];
    updatedBatches[bIdx] = {
      ...batch,
      students: nextStudents,
      updatedAt: new Date().toISOString(),
    };
    saveStore({ ...storeCache, batches: updatedBatches });
    res.json({ ok: true });
  });

  // --- Strictly Isolated Teacher Intake Portal API (/api/portal/:shareToken) ---
  app.get('/api/portal/:shareToken', (req, res) => {
    const { shareToken } = req.params;
    if (!isValidShareToken(shareToken)) {
      res.status(404).json({ error: 'Invalid or expired school form link.' });
      return;
    }
    const batch = storeCache.batches.find((b) => b.shareToken === shareToken);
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
    const bIdx = storeCache.batches.findIndex((b) => b.shareToken === shareToken);
    if (bIdx === -1) {
      res.status(404).json({ error: 'School intake form not found.' });
      return;
    }
    const batch = storeCache.batches[bIdx];
    if (batch.formPaused) {
      res.status(403).json({ error: 'Submissions for this form are currently paused by the studio.' });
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
    const student: StudentRecord = {
      id: `stu_${crypto.randomBytes(6).toString('hex')}`,
      ...parsed.data,
      updatedAt: new Date().toISOString(),
    };
    const updatedBatches = [...storeCache.batches];
    updatedBatches[bIdx] = {
      ...batch,
      students: [student, ...batch.students],
      updatedAt: new Date().toISOString(),
    };
    saveStore({ ...storeCache, batches: updatedBatches });
    res.status(201).json({ student });
  });

  app.patch('/api/portal/:shareToken/students/:studentId', (req, res) => {
    const { shareToken, studentId } = req.params;
    if (!isValidShareToken(shareToken) || !isValidId(studentId)) {
      res.status(400).json({ error: 'Invalid link or student identifier.' });
      return;
    }
    const bIdx = storeCache.batches.findIndex((b) => b.shareToken === shareToken);
    if (bIdx === -1) {
      res.status(404).json({ error: 'School intake form not found.' });
      return;
    }
    const batch = storeCache.batches[bIdx];
    if (batch.formPaused) {
      res.status(403).json({ error: 'Edits are paused because this form is currently closed.' });
      return;
    }
    const sIdx = batch.students.findIndex((s) => s.id === studentId);
    if (sIdx === -1) {
      res.status(404).json({ error: 'Student entry not found.' });
      return;
    }
    const parsed = sanitizeStudentInput(req.body || {});
    if (parsed.ok === false) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    const updatedStudent: StudentRecord = {
      ...batch.students[sIdx],
      ...parsed.data,
      updatedAt: new Date().toISOString(),
    };
    const updatedStudents = [...batch.students];
    updatedStudents[sIdx] = updatedStudent;
    const updatedBatches = [...storeCache.batches];
    updatedBatches[bIdx] = {
      ...batch,
      students: updatedStudents,
      updatedAt: new Date().toISOString(),
    };
    saveStore({ ...storeCache, batches: updatedBatches });
    res.json({ student: updatedStudent });
  });

  app.delete('/api/portal/:shareToken/students/:studentId', (req, res) => {
    const { shareToken, studentId } = req.params;
    if (!isValidShareToken(shareToken) || !isValidId(studentId)) {
      res.status(400).json({ error: 'Invalid link or student identifier.' });
      return;
    }
    const bIdx = storeCache.batches.findIndex((b) => b.shareToken === shareToken);
    if (bIdx === -1) {
      res.status(404).json({ error: 'School intake form not found.' });
      return;
    }
    const batch = storeCache.batches[bIdx];
    if (batch.formPaused) {
      res.status(403).json({ error: 'Form is currently closed.' });
      return;
    }
    const nextStudents = batch.students.filter((s) => s.id !== studentId);
    if (nextStudents.length === batch.students.length) {
      res.status(404).json({ error: 'Student entry not found.' });
      return;
    }
    const updatedBatches = [...storeCache.batches];
    updatedBatches[bIdx] = {
      ...batch,
      students: nextStudents,
      updatedAt: new Date().toISOString(),
    };
    saveStore({ ...storeCache, batches: updatedBatches });
    res.json({ ok: true });
  });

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
    console.log(`CardCraft Studio server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
