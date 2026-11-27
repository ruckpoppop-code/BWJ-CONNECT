import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const DEFAULT_SHARE_APP_URL =
  'https://ais-pre-5ymkfwp74cnkzksmo6ejik-240150398858.asia-southeast1.run.app';
const ADMIN_CONTACT_DEFAULT =
  'LINE / Facebook: ทักแชทแอดมินเพื่อรับรหัสเข้าใช้งาน (หรืออีเมล ruckpoppop@gmail.com)';
const DEFAULT_TRIAL_DAYS = 10;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const TOKEN_TTL_MS = 12 * MS_PER_DAY;
const VALID_CODE_REGEX = /^[A-Z0-9-]{4,32}$/;

function resolvePublicShareUrl(): string {
  const raw = process.env.APP_URL?.trim() ?? '';
  const unquoted = raw.replace(/^["']|["']$/g, '').trim();
  const lower = unquoted.toLowerCase();
  if (
    !unquoted ||
    unquoted.startsWith('MY_') ||
    unquoted.startsWith('YOUR_') ||
    (unquoted.startsWith('<') && unquoted.endsWith('>')) ||
    lower === 'undefined' ||
    lower === 'null'
  ) {
    return DEFAULT_SHARE_APP_URL;
  }
  try {
    const parsed = new URL(unquoted);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return DEFAULT_SHARE_APP_URL;
    }
    if (parsed.hostname.startsWith('ais-dev-')) {
      parsed.hostname = parsed.hostname.replace(/^ais-dev-/, 'ais-pre-');
    }
    return parsed.origin;
  } catch {
    return DEFAULT_SHARE_APP_URL;
  }
}

const IN_MEMORY_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : IN_MEMORY_SESSION_SECRET;
}

function getConfiguredAdminPasscode(): string | null {
  const raw = process.env.ADMIN_PASSCODE?.trim() ?? '';
  const unquoted = raw.replace(/^["']|["']$/g, '').trim();
  const lower = unquoted.toLowerCase();
  if (
    !unquoted ||
    unquoted.startsWith('MY_') ||
    unquoted.startsWith('YOUR_') ||
    (unquoted.startsWith('<') && unquoted.endsWith('>')) ||
    lower === 'undefined' ||
    lower === 'null' ||
    lower === 'placeholder' ||
    lower === 'changeme'
  ) {
    return null;
  }
  return unquoted;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_PATH = path.resolve(DATA_DIR, 'bwj_licenses.json');
if (!STORE_PATH.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid store path configuration');
}

export type CodeStatus = 'ACTIVE' | 'SUSPENDED';

export type AdminAuditAction =
  | 'CREATE_CODE'
  | 'EXTEND_DAYS'
  | 'RESET_DAYS'
  | 'SUSPEND_CODE'
  | 'ACTIVATE_CODE'
  | 'UPDATE_NOTE'
  | 'UPDATE_POLICY'
  | 'CLAIM_ADMIN';

interface AccessCodeRecord {
  code: string;
  customerName: string;
  note: string;
  status: CodeStatus;
  planDays: number;
  createdAtMs: number;
  activatedAtMs: number | null;
  lastUsedAtMs: number | null;
  expiresAtMs: number | null;
  updatedAtMs: number;
}

interface SystemConfig {
  defaultDays: number;
  contactText: string;
  announcement: string;
  updatedAtMs: number;
}

interface AdminAuditLog {
  id: string;
  action: AdminAuditAction;
  targetCode: string;
  detail: string;
  createdAtMs: number;
}

interface StoreSchema {
  adminPasscodeHash: string | null;
  codes: Record<string, AccessCodeRecord>;
  systemConfig: SystemConfig;
  adminLogs: AdminAuditLog[];
}

function createInitialStore(): StoreSchema {
  return {
    adminPasscodeHash: null,
    codes: {},
    systemConfig: {
      defaultDays: DEFAULT_TRIAL_DAYS,
      contactText: ADMIN_CONTACT_DEFAULT,
      announcement: '',
      updatedAtMs: Date.now(),
    },
    adminLogs: [],
  };
}

function loadStore(): StoreSchema {
  try {
    if (!fs.existsSync(STORE_PATH)) {
      return createInitialStore();
    }
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreSchema>;
    return {
      adminPasscodeHash:
        typeof parsed.adminPasscodeHash === 'string' ? parsed.adminPasscodeHash : null,
      codes: parsed.codes && typeof parsed.codes === 'object' ? parsed.codes : {},
      systemConfig: parsed.systemConfig ?? createInitialStore().systemConfig,
      adminLogs: Array.isArray(parsed.adminLogs) ? parsed.adminLogs : [],
    };
  } catch (err) {
    console.error('Failed to load license store, starting fresh:', err);
    return createInitialStore();
  }
}

let store: StoreSchema = loadStore();

function saveStore(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpPath = path.resolve(DATA_DIR, `bwj_licenses.${process.pid}.tmp`);
  if (!tmpPath.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid temporary store path');
  }
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, STORE_PATH);
}

function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasscodeHash(passcode: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(passcode, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function verifyEnvAdminPasscode(passcode: string, configuredPasscode: string): boolean {
  const candidate = crypto.createHash('sha256').update(passcode).digest();
  const expected = crypto.createHash('sha256').update(configuredPasscode).digest();
  return crypto.timingSafeEqual(candidate, expected);
}

interface SessionPayload {
  role: 'ADMIN' | 'USER';
  code: string;
  label: string;
  iat: number;
  exp: number;
}

function signToken(role: 'ADMIN' | 'USER', code: string, label: string): string {
  const now = Date.now();
  const payload: SessionPayload = {
    role,
    code,
    label,
    iat: now,
    exp: now + TOKEN_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sigB64}`;
}

function verifyToken(token: string): SessionPayload | null {
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const payloadB64 = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64) return null;

  const expectedSigB64 = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64);
  const expBuf = Buffer.from(expectedSigB64);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as SessionPayload;
    if (
      !parsed ||
      (parsed.role !== 'ADMIN' && parsed.role !== 'USER') ||
      typeof parsed.code !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function normalizeCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

function generateReadableCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let part1 = '';
  let part2 = '';
  for (let i = 0; i < 4; i++) {
    part1 += alphabet[bytes[i] % alphabet.length];
    part2 += alphabet[bytes[i + 4] % alphabet.length];
  }
  return `BWJ-${part1}-${part2}`;
}

function appendAuditLog(
  action: AdminAuditAction,
  targetCode: string,
  detail: string
): void {
  const log: AdminAuditLog = {
    id: crypto.randomUUID(),
    action,
    targetCode: targetCode.slice(0, 64),
    detail: detail.slice(0, 300),
    createdAtMs: Date.now(),
  };
  store.adminLogs = [log, ...store.adminLogs].slice(0, 200);
}

interface AuthedRequest extends Request {
  session?: SessionPayload;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'กรุณากรอกรหัสเข้าใช้งานก่อนดำเนินการ' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'เซสชันหมดอายุ กรุณากรอกรหัสเข้าใช้งานใหม่อีกครั้ง' });
    return;
  }
  req.session = payload;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.session || req.session.role !== 'ADMIN') {
    res.status(403).json({ error: 'เฉพาะแอดมินเท่านั้นที่ดำเนินการนี้ได้' });
    return;
  }
  next();
}

function buildSessionView(payload: SessionPayload) {
  if (payload.role === 'ADMIN') {
    return {
      role: 'ADMIN' as const,
      code: 'ADMIN',
      customerName: 'Admin (BWJ REMAP)',
      status: 'ACTIVE' as const,
      planDays: 3650,
      activatedAtMs: payload.iat,
      expiresAtMs: payload.iat + 3650 * MS_PER_DAY,
      systemConfig: store.systemConfig,
    };
  }

  const record = store.codes[payload.code];
  if (!record) {
    return null;
  }

  return {
    role: 'USER' as const,
    code: record.code,
    customerName: record.customerName,
    status: record.status,
    planDays: record.planDays,
    activatedAtMs: record.activatedAtMs,
    expiresAtMs: record.expiresAtMs,
    systemConfig: store.systemConfig,
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  // Public bootstrap info (no PII, no secrets)
  app.get('/api/access/bootstrap', (_req, res) => {
    const hasEnvPasscode = Boolean(getConfiguredAdminPasscode());
    res.json({
      adminConfigured: hasEnvPasscode || Boolean(store.adminPasscodeHash),
      defaultDays: store.systemConfig.defaultDays,
      contactText: store.systemConfig.contactText,
      shareUrl: resolvePublicShareUrl(),
    });
  });

  // Customer login / activation using an access code issued by Admin
  app.post('/api/access/activate', (req, res) => {
    const code = normalizeCode(req.body?.code);
    if (!VALID_CODE_REGEX.test(code)) {
      res.status(400).json({ error: 'รูปแบบรหัสไม่ถูกต้อง กรุณาตรวจสอบรหัสที่ได้จากแอดมิน' });
      return;
    }

    const record = store.codes[code];
    if (!record) {
      res.status(401).json({
        error: 'ไม่พบรหัสนี้ในระบบ — กรุณาทักข้อความหาแอดมินเพื่อขอรหัสใช้งาน 10 วัน',
      });
      return;
    }

    if (record.status === 'SUSPENDED') {
      res.status(403).json({
        error: 'รหัสนี้ถูกระงับการใช้งานชั่วคราว กรุณาติดต่อแอดมิน',
      });
      return;
    }

    const now = Date.now();
    const customerNameInput =
      typeof req.body?.customerName === 'string'
        ? req.body.customerName.trim().slice(0, 80)
        : '';

    if (record.activatedAtMs === null || record.expiresAtMs === null) {
      const days = Math.max(1, record.planDays || store.systemConfig.defaultDays || DEFAULT_TRIAL_DAYS);
      record.activatedAtMs = now;
      record.expiresAtMs = now + days * MS_PER_DAY;
    }
    if (customerNameInput && !record.customerName) {
      record.customerName = customerNameInput;
    }
    record.lastUsedAtMs = now;
    record.updatedAtMs = now;
    saveStore();

    const token = signToken('USER', record.code, record.customerName || record.code);
    const session = buildSessionView({
      role: 'USER',
      code: record.code,
      label: record.customerName || record.code,
      iat: now,
      exp: now + TOKEN_TTL_MS,
    });

    res.json({
      token,
      session,
    });
  });

  // First-run one-time Admin passcode setup (only if ADMIN_PASSCODE env is unset and no hash saved yet)
  app.post('/api/admin/claim', (req, res) => {
    if (getConfiguredAdminPasscode()) {
      res.status(403).json({ error: 'ตั้งค่ารหัสผ่านแอดมินผ่านระบบ Secrets แล้ว กรุณาเข้าสู่ระบบโดยตรง' });
      return;
    }
    if (store.adminPasscodeHash) {
      res.status(409).json({ error: 'ตั้งรหัสแอดมินไว้แล้ว กรุณาเข้าสู่ระบบด้วยรหัสแอดมิน' });
      return;
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (passcode.length < 4 || passcode.length > 128) {
      res.status(400).json({ error: 'รหัสแอดมินต้องมีความยาว 4–128 ตัวอักษร' });
      return;
    }

    store.adminPasscodeHash = hashPasscode(passcode);
    appendAuditLog('CLAIM_ADMIN', 'ADMIN', 'ตั้งรหัสผ่าน Admin สำเร็จ');
    saveStore();

    const now = Date.now();
    const token = signToken('ADMIN', 'ADMIN', 'Admin (BWJ REMAP)');
    res.status(201).json({
      token,
      session: buildSessionView({
        role: 'ADMIN',
        code: 'ADMIN',
        label: 'Admin (BWJ REMAP)',
        iat: now,
        exp: now + TOKEN_TTL_MS,
      }),
    });
  });

  // Admin login with Admin passcode
  app.post('/api/admin/login', (req, res) => {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (!passcode) {
      res.status(400).json({ error: 'กรุณากรอกรหัสแอดมิน' });
      return;
    }

    const envPasscode = getConfiguredAdminPasscode();
    const valid = envPasscode
      ? verifyEnvAdminPasscode(passcode, envPasscode)
      : store.adminPasscodeHash
      ? verifyPasscodeHash(passcode, store.adminPasscodeHash)
      : false;

    if (!valid) {
      res.status(401).json({
        error:
          'รหัสแอดมินไม่ถูกต้อง (หากต้องการตั้งรหัสที่ต้องการ ให้ตั้งค่า ADMIN_PASSCODE ใน Settings → Secrets)',
      });
      return;
    }

    const now = Date.now();
    const token = signToken('ADMIN', 'ADMIN', 'Admin (BWJ REMAP)');
    res.json({
      token,
      session: buildSessionView({
        role: 'ADMIN',
        code: 'ADMIN',
        label: 'Admin (BWJ REMAP)',
        iat: now,
        exp: now + TOKEN_TTL_MS,
      }),
    });
  });

  // Live session check (reflects admin extensions, resets, suspensions, and announcements)
  app.get('/api/access/me', requireAuth, (req: AuthedRequest, res) => {
    const view = buildSessionView(req.session!);
    if (!view) {
      res.status(401).json({ error: 'รหัสนี้ไม่มีอยู่ในระบบแล้ว กรุณาติดต่อแอดมิน' });
      return;
    }
    res.json({ session: view });
  });

  // Admin: overview of all issued codes + config + audit logs
  app.get('/api/admin/overview', requireAuth, requireAdmin, (_req, res) => {
    const codes = Object.values(store.codes).sort((a, b) => b.createdAtMs - a.createdAtMs);
    res.json({
      codes,
      systemConfig: store.systemConfig,
      adminLogs: store.adminLogs.slice(0, 60),
    });
  });

  // Admin: generate a new 10-day access code for a customer who messaged
  app.post('/api/admin/codes', requireAuth, requireAdmin, (req, res) => {
    const customerName =
      typeof req.body?.customerName === 'string'
        ? req.body.customerName.trim().slice(0, 80)
        : '';
    const note =
      typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 300) : '';
    const rawDays = Number(req.body?.days);
    const planDays = Number.isFinite(rawDays)
      ? Math.max(1, Math.min(3650, Math.round(rawDays)))
      : store.systemConfig.defaultDays || DEFAULT_TRIAL_DAYS;

    let code = generateReadableCode();
    while (store.codes[code]) {
      code = generateReadableCode();
    }

    const now = Date.now();
    const record: AccessCodeRecord = {
      code,
      customerName: customerName || 'ลูกค้าทั่วไป',
      note,
      status: 'ACTIVE',
      planDays,
      createdAtMs: now,
      activatedAtMs: null,
      lastUsedAtMs: null,
      expiresAtMs: null,
      updatedAtMs: now,
    };

    store.codes[code] = record;
    appendAuditLog(
      'CREATE_CODE',
      code,
      `สร้างรหัส ${code} (${planDays} วัน) ให้ ${record.customerName}`
    );
    saveStore();

    res.status(201).json({ code: record });
  });

  // Admin: extend or reset a code's days
  app.post('/api/admin/codes/:code/extend', requireAuth, requireAdmin, (req, res) => {
    const code = normalizeCode(req.params.code);
    const target = store.codes[code];
    if (!VALID_CODE_REGEX.test(code) || !target) {
      res.status(404).json({ error: 'ไม่พบรหัสนี้ในระบบ' });
      return;
    }

    const rawDays = Number(req.body?.days);
    if (!Number.isFinite(rawDays)) {
      res.status(400).json({ error: 'จำนวนวันไม่ถูกต้อง' });
      return;
    }
    const days = Math.max(1, Math.min(3650, Math.round(rawDays)));
    const resetFromNow = Boolean(req.body?.resetFromNow);
    const now = Date.now();

    target.status = 'ACTIVE';
    if (target.activatedAtMs === null || target.expiresAtMs === null) {
      target.planDays = resetFromNow ? days : Math.min(3650, target.planDays + days);
    } else {
      const baseMs = resetFromNow ? now : Math.max(now, target.expiresAtMs);
      target.expiresAtMs = baseMs + days * MS_PER_DAY;
      target.planDays = resetFromNow ? days : Math.min(3650, target.planDays + days);
    }
    target.updatedAtMs = now;

    appendAuditLog(
      resetFromNow ? 'RESET_DAYS' : 'EXTEND_DAYS',
      target.code,
      resetFromNow
        ? `รีเซ็ตสิทธิ์ใหม่เป็น ${days} วัน (${target.customerName})`
        : `ต่ออายุเพิ่ม +${days} วัน (${target.customerName})`
    );
    saveStore();
    res.json({ code: target });
  });

  // Admin: suspend or reactivate a code
  app.post('/api/admin/codes/:code/status', requireAuth, requireAdmin, (req, res) => {
    const code = normalizeCode(req.params.code);
    const target = store.codes[code];
    if (!VALID_CODE_REGEX.test(code) || !target) {
      res.status(404).json({ error: 'ไม่พบรหัสนี้ในระบบ' });
      return;
    }
    const nextStatus = req.body?.status;
    if (nextStatus !== 'ACTIVE' && nextStatus !== 'SUSPENDED') {
      res.status(400).json({ error: 'สถานะไม่ถูกต้อง' });
      return;
    }

    target.status = nextStatus;
    target.updatedAtMs = Date.now();
    appendAuditLog(
      nextStatus === 'SUSPENDED' ? 'SUSPEND_CODE' : 'ACTIVATE_CODE',
      target.code,
      nextStatus === 'SUSPENDED'
        ? `ระงับรหัส ${target.code} (${target.customerName})`
        : `ปลดระงับรหัส ${target.code} (${target.customerName})`
    );
    saveStore();
    res.json({ code: target });
  });

  // Admin: update customer name / note
  app.post('/api/admin/codes/:code/note', requireAuth, requireAdmin, (req, res) => {
    const code = normalizeCode(req.params.code);
    const target = store.codes[code];
    if (!VALID_CODE_REGEX.test(code) || !target) {
      res.status(404).json({ error: 'ไม่พบรหัสนี้ในระบบ' });
      return;
    }

    if (typeof req.body?.customerName === 'string' && req.body.customerName.trim()) {
      target.customerName = req.body.customerName.trim().slice(0, 80);
    }
    const cleanNote = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 300) : '';
    target.note = cleanNote;
    target.updatedAtMs = Date.now();
    appendAuditLog(
      'UPDATE_NOTE',
      target.code,
      cleanNote ? `อัปเดตหมายเหตุ: ${cleanNote}` : 'ล้างหมายเหตุรหัส'
    );
    saveStore();
    res.json({ code: target });
  });

  // Admin: update default days, contact info for getting codes, and announcement
  app.post('/api/admin/policy', requireAuth, requireAdmin, (req, res) => {
    const rawDays = Number(req.body?.defaultDays);
    const defaultDays = Number.isFinite(rawDays)
      ? Math.max(1, Math.min(365, Math.round(rawDays)))
      : DEFAULT_TRIAL_DAYS;
    const contactText =
      typeof req.body?.contactText === 'string' && req.body.contactText.trim()
        ? req.body.contactText.trim().slice(0, 250)
        : ADMIN_CONTACT_DEFAULT;
    const announcement =
      typeof req.body?.announcement === 'string' ? req.body.announcement.trim().slice(0, 300) : '';

    store.systemConfig = {
      defaultDays,
      contactText,
      announcement,
      updatedAtMs: Date.now(),
    };
    appendAuditLog(
      'UPDATE_POLICY',
      'SYSTEM',
      `อัปเดตวันเริ่มต้น ${defaultDays} วัน และช่องทางติดต่อขอรหัส`
    );
    saveStore();
    res.json({ systemConfig: store.systemConfig });
  });

  // Vite or static build serving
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
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BWJ REMAP server listening on port ${PORT}`);
  });
}

void startServer();
