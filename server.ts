import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import type { IncomingMessage } from 'node:http';
import { WebSocketServer, WebSocket, type RawData } from 'ws';
import { createServer as createViteServer } from 'vite';

dotenv.config();

function resolveServerPort(): number {
  const idx = process.argv.indexOf('--port');
  if (idx !== -1 && process.argv[idx + 1]) {
    const cliPort = Number(process.argv[idx + 1]);
    if (Number.isFinite(cliPort) && cliPort > 0) return cliPort;
  }
  const envPort = Number(process.env.PORT || 3000);
  return Number.isFinite(envPort) && envPort > 0 ? envPort : 3000;
}

const PORT = resolveServerPort();
const DEFAULT_SHARE_APP_URL =
  'https://ais-pre-5ymkfwp74cnkzksmo6ejik-240150398858.asia-southeast1.run.app';
const DEFAULT_LINE_GROUP_URL = 'https://line.me/R/ti/g/F-QnZqgKJV';
const ADMIN_CONTACT_DEFAULT =
  'LINE / Facebook: ทักแชทแอดมินหรือเข้ากลุ่ม LINE เพื่อรับการดูแล (หรืออีเมล ruckpoppop@gmail.com)';
const DEFAULT_TRIAL_DAYS = 1;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const TOKEN_TTL_MS = 12 * MS_PER_DAY;
const PERMANENT_TOKEN_TTL_MS = 365 * MS_PER_DAY;
const SESSION_COOKIE_NAME = 'bwj_session';
const DEVICE_COOKIE_NAME = 'bwj_dev';
const VALID_CODE_REGEX = /^[A-Z0-9-]{4,32}$/;
const VALID_PHONE_REGEX = /^0[0-9]{8,9}$/;
const VALID_DEVICE_ID_REGEX = /^[a-zA-Z0-9_-]{12,64}$/;
const MAX_HOMEPAGE_HTML_CHARS = 20_000;
const MAX_HOMEPAGE_CSS_CHARS = 20_000;
const MAX_PERMANENT_PHONE_SLOTS = 20;
const AUTO_EXTEND_COOLDOWN_MS = 60 * 60 * 1000;
const MS_PER_HOUR = 60 * 60 * 1000;
const CURRENT_APP_VERSION = '2026.12.30-1';
const MAINTENANCE_ADMIN_ALLOWED_PHONE = '0636417425';
const MAINTENANCE_RIDER_CODE = 'RIDERREMAP';
const DEFAULT_MAINTENANCE_TITLE = 'ป้ายประกาศปิดปรับปรุงระบบชั่วคราว';
const DEFAULT_MAINTENANCE_MESSAGE =
  'ปิดระบบการใช้งานทุกรหัสชั่วคราว · เปิดใช้งานวันอาทิตย์ เวลา 21.00 น. (เปิดพร้อมใช้งานเต็มที่ รถเกียร์ รถออโต้ ใช้งานได้เต็มประสิทธิภาพ)';
const LEGACY_DEFAULT_ANNOUNCEMENT =
  'อัปเดตเวอร์ชันใหม่: ลิงก์เข้าแชท LINE แอดมิน และคลังบันทึกปรับจูนพร้อมใช้งานแล้ว!';
const DEFAULT_RELEASE_ANNOUNCEMENT =
  'สวัสดีปีใหม่ 2570! อัปเดตใหม่: ตารางจูนเวลาฉีด (ms), โหมดจูนตอนสตาร์ท (ตามรอบสด), เกจ์ AFR/Lambda เรืองแสงตามโซน, เกจ์ Defi คู่ & แสงเลเซอร์, ESP32 BLE และปุ่มจดจำรหัส';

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

function getConfiguredExtraAdminPasscodes(): string[] {
  const raw = process.env.ADMIN_EXTRA_PASSCODES?.trim() ?? '';
  if (!raw) return [];
  return raw
    .split(',')
    .map((item) => item.replace(/^["']|["']$/g, '').trim())
    .filter((item) => item.length >= 4 && !item.startsWith('MY_') && !item.startsWith('YOUR_'));
}

const ADMIN_SCRYPT_HASHES: readonly string[] = [
  'a7e25364d3497d2f5c20ed617ab3946b:c187d0f7e0df5ec3eb77f86ddb3146cb1c20dc161652b83cc8af25a5fff150e96a3c79d2a9b2da1aa23bd067f9ce4ba58dccaa264c76f8a6461fd303a16b02b5',
  'ecae3b169e22e41c8c501133f883c5bd:1f2d0f84b28b16b89183b723b95745f37b48efc9aac03f1a1b835f43f3e9cc45bc7161d19cf1d259a2c6e610352601eee8a1aa864d296d5aa40e9d2e9c5bad57',
];

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_PATH = path.resolve(DATA_DIR, 'bwj_licenses.json');
const STORE_BACKUP_PATH = path.resolve(DATA_DIR, 'bwj_licenses.bak.json');
const VAULT_DIR = path.resolve(DATA_DIR, 'bwj_vault');
if (
  !STORE_PATH.startsWith(DATA_DIR + path.sep) ||
  !STORE_BACKUP_PATH.startsWith(DATA_DIR + path.sep) ||
  !VAULT_DIR.startsWith(DATA_DIR + path.sep)
) {
  throw new Error('Invalid store path configuration');
}
const MAX_VAULT_BIN_BYTES = 2 * 1024 * 1024;
const MAX_VAULT_XDF_BYTES = 2 * 1024 * 1024;
const VALID_VAULT_FILE_ID_REGEX = /^vf_[a-f0-9]{12,24}$/;

export type CodeStatus = 'ACTIVE' | 'SUSPENDED';

export type AdminAuditAction =
  | 'CREATE_CODE'
  | 'EXTEND_DAYS'
  | 'RESET_DAYS'
  | 'SUSPEND_CODE'
  | 'ACTIVATE_CODE'
  | 'UPDATE_NOTE'
  | 'UPDATE_POLICY'
  | 'CLAIM_ADMIN'
  | 'SAVE_PHONES'
  | 'SUSPEND_PHONE'
  | 'ACTIVATE_PHONE'
  | 'DELETE_PHONE'
  | 'MARK_SENT'
  | 'PUSH_UPDATE'
  | 'CLAIM_TRIAL'
  | 'RESET_DEVICE'
  | 'AUTO_EXTEND'
  | 'AUDIT_CHECK_KEYS'
  | 'TRACK_LONG_KEY'
  | 'UPDATE_ISSUE'
  | 'DELETE_ISSUE'
  | 'UPLOAD_VAULT_FILE'
  | 'DELETE_VAULT_FILE';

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
  sentAtMs?: number | null;
  sentChannel?: string | null;
  boundDeviceId?: string | null;
  boundDeviceInfo?: string | null;
  boundAtMs?: number | null;
  autoExtend?: boolean;
  autoExtendCount?: number;
  lastAutoExtendedAtMs?: number | null;
  monitoredLongTerm?: boolean;
  monitoredSinceMs?: number | null;
  lastMonitoredAtMs?: number | null;
  monitorCheckCount?: number;
}

interface PermanentPhoneRecord {
  slot: number;
  phone: string;
  customerName: string;
  note: string;
  status: CodeStatus;
  createdAtMs: number;
  lastUsedAtMs: number | null;
  updatedAtMs: number;
}

interface SystemConfig {
  defaultDays: number;
  autoExtendEnabled?: boolean;
  autoExtendDays?: number;
  autoExtendTriggerHours?: number;
  contactText: string;
  lineGroupUrl?: string;
  apkDownloadUrl?: string;
  iosInstallUrl?: string;
  announcement: string;
  maintenanceClosed?: boolean;
  maintenanceBannerTitle?: string;
  maintenanceBannerMessage?: string;
  updatedAtMs: number;
  appVersion?: string;
  releaseUpdatedAtMs?: number;
}

interface AdminAuditLog {
  id: string;
  action: AdminAuditAction;
  targetCode: string;
  detail: string;
  createdAtMs: number;
}

interface PendingAccessRequest {
  id: string;
  phoneOrCode: string;
  customerName: string;
  deviceInfo: string;
  createdAtMs: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  issuedCode?: string;
}

export type IssueSeverity = 'HIGH' | 'MEDIUM' | 'LOW';
export type IssueStatus = 'OPEN' | 'RESOLVED';

interface IssueReportRecord {
  id: string;
  reporterCode: string;
  reporterName: string;
  vehicleModel: string;
  ecuCode: string;
  headerMode: string;
  ecmId: string;
  otgConnected: boolean;
  category: string;
  severity: IssueSeverity;
  message: string;
  status: IssueStatus;
  adminReply: string;
  createdAtMs: number;
  updatedAtMs: number;
  resolvedAtMs: number | null;
}

export type VaultFileKind = 'BIN' | 'XDF';

interface FlashSessionLogRecord {
  id: string;
  reporterCode: string;
  reporterName: string;
  vehicleModel: string;
  ecuCode: string;
  ecmId: string;
  headerMode: string;
  activeHeader: string;
  recoveryMode: boolean;
  fileName: string;
  fileSizeKb: number;
  checksumOffsetHex: string;
  success: boolean;
  errorMessage: string;
  durationMs: number;
  logs: string[];
  createdAtMs: number;
}

interface SharedVaultFileRecord {
  id: string;
  kind: VaultFileKind;
  fileName: string;
  ecuCode: string;
  modelLabel: string;
  stageLabel: string;
  fuelSpec: string;
  revLimitRpm: number | null;
  sizeBytes: number;
  sizeKb: number;
  checksumHex: string;
  tableCount: number;
  scalarCount: number;
  notes: string;
  uploadedAtMs: number;
  uploadedBy: string;
}

interface HomepageContentVersion {
  html: string;
  css: string;
  updatedAtMs: number;
}

interface HomepageContentStore {
  draft: HomepageContentVersion;
  published: HomepageContentVersion;
}

interface StoreSchema {
  adminPasscodeHash: string | null;
  codes: Record<string, AccessCodeRecord>;
  permanentPhones: Record<string, PermanentPhoneRecord>;
  deviceTrialKeys: Record<string, string>;
  pendingRequests: PendingAccessRequest[];
  issueReports: IssueReportRecord[];
  flashLogs?: FlashSessionLogRecord[];
  vaultFiles: SharedVaultFileRecord[];
  systemConfig: SystemConfig;
  homepageContent: HomepageContentStore;
  adminLogs: AdminAuditLog[];
}

function createEmptyHomepageContent(): HomepageContentStore {
  return {
    draft: { html: '', css: '', updatedAtMs: 0 },
    published: { html: '', css: '', updatedAtMs: 0 },
  };
}

function normalizeHomepageContent(value: unknown): HomepageContentStore {
  if (!value || typeof value !== 'object') return createEmptyHomepageContent();
  const content = value as Partial<HomepageContentStore>;
  const normalizeVersion = (version: unknown): HomepageContentVersion => {
    if (!version || typeof version !== 'object') {
      return { html: '', css: '', updatedAtMs: 0 };
    }
    const record = version as Partial<HomepageContentVersion>;
    return {
      html:
        typeof record.html === 'string' && record.html.length <= MAX_HOMEPAGE_HTML_CHARS
          ? record.html
          : '',
      css:
        typeof record.css === 'string' && record.css.length <= MAX_HOMEPAGE_CSS_CHARS
          ? record.css
          : '',
      updatedAtMs:
        typeof record.updatedAtMs === 'number' && Number.isFinite(record.updatedAtMs)
          ? record.updatedAtMs
          : 0,
    };
  };

  return {
    draft: normalizeVersion(content.draft),
    published: normalizeVersion(content.published),
  };
}

function createInitialStore(): StoreSchema {
  const now = Date.now();
  const phones: Record<string, PermanentPhoneRecord> = {
    '0840473982': {
      slot: 1,
      phone: '0840473982',
      customerName: 'RIDER REMAP',
      note: 'สิทธิ์ถาวร (เบอร์ลงทะเบียน)',
      status: 'ACTIVE',
      createdAtMs: now,
      lastUsedAtMs: null,
      updatedAtMs: now,
    },
    '0931464743': {
      slot: 2,
      phone: '0931464743',
      customerName: 'ช.ช่างเบนซ์ / สายชิว',
      note: 'สิทธิ์ถาวร (เบอร์ลงทะเบียน)',
      status: 'ACTIVE',
      createdAtMs: now,
      lastUsedAtMs: null,
      updatedAtMs: now,
    },
    '0958684030': {
      slot: 3,
      phone: '0958684030',
      customerName: 'ช.ช่างต่าย',
      note: 'สิทธิ์ถาวร (เบอร์ลงทะเบียน)',
      status: 'ACTIVE',
      createdAtMs: now,
      lastUsedAtMs: null,
      updatedAtMs: now,
    },
    '0827194569': {
      slot: 4,
      phone: '0827194569',
      customerName: 'ถาวร ล้อคอินได้เลย',
      note: 'สิทธิ์ถาวร (เบอร์ลงทะเบียน)',
      status: 'ACTIVE',
      createdAtMs: now,
      lastUsedAtMs: null,
      updatedAtMs: now,
    },
    '0891234567': {
      slot: 5,
      phone: '0891234567',
      customerName: 'ช่างบอย เรซซิ่ง',
      note: 'สิทธิ์ถาวร (เบอร์ลงทะเบียน)',
      status: 'ACTIVE',
      createdAtMs: now,
      lastUsedAtMs: null,
      updatedAtMs: now,
    },
    '0819876543': {
      slot: 6,
      phone: '0819876543',
      customerName: 'อู่ช่างเอก จูนเนอร์',
      note: 'สิทธิ์ถาวร (เบอร์ลงทะเบียน)',
      status: 'ACTIVE',
      createdAtMs: now,
      lastUsedAtMs: null,
      updatedAtMs: now,
    },
    '0923456789': {
      slot: 7,
      phone: '0923456789',
      customerName: 'ช่างต้น ปทุมธานี',
      note: 'สิทธิ์ถาวร (เบอร์ลงทะเบียน)',
      status: 'ACTIVE',
      createdAtMs: now,
      lastUsedAtMs: null,
      updatedAtMs: now,
    },
    '0834567890': {
      slot: 8,
      phone: '0834567890',
      customerName: 'ช่างเบิร์ด หลักห้า',
      note: 'สิทธิ์ถาวร (เบอร์ลงทะเบียน)',
      status: 'ACTIVE',
      createdAtMs: now,
      lastUsedAtMs: null,
      updatedAtMs: now,
    },
    '0901112233': {
      slot: 9,
      phone: '0901112233',
      customerName: 'ช่างโต้ง สุพรรณ',
      note: 'สิทธิ์ถาวร (เบอร์ลงทะเบียน)',
      status: 'ACTIVE',
      createdAtMs: now,
      lastUsedAtMs: null,
      updatedAtMs: now,
    },
    '0889998877': {
      slot: 10,
      phone: '0889998877',
      customerName: 'ช่างหนึ่ง ชลบุรี',
      note: 'สิทธิ์ถาวร (เบอร์ลงทะเบียน)',
      status: 'ACTIVE',
      createdAtMs: now,
      lastUsedAtMs: null,
      updatedAtMs: now,
    },
    '0654263967': {
      slot: 11,
      phone: '0654263967',
      customerName: 'PlB ท่อซิ่ง',
      note: 'สิทธิ์ถาวร (เบอร์ลงทะเบียน)',
      status: 'ACTIVE',
      createdAtMs: now,
      lastUsedAtMs: null,
      updatedAtMs: now,
    },
    '0636417425': {
      slot: 12,
      phone: '0636417425',
      customerName: 'สมาชิกถาวร #12',
      note: 'สิทธิ์ถาวร (เบอร์ลงทะเบียน)',
      status: 'ACTIVE',
      createdAtMs: now,
      lastUsedAtMs: null,
      updatedAtMs: now,
    },
    '0986457664': {
      slot: 13,
      phone: '0986457664',
      customerName: 'สมาชิกถาวร #13',
      note: 'สิทธิ์ถาวร (เบอร์ลงทะเบียน)',
      status: 'ACTIVE',
      createdAtMs: now,
      lastUsedAtMs: null,
      updatedAtMs: now,
    },
    '0639951106': {
      slot: 14,
      phone: '0639951106',
      customerName: 'ท่าช้ำ',
      note: 'สิทธิ์ถาวร (เบอร์ลงทะเบียน)',
      status: 'ACTIVE',
      createdAtMs: now,
      lastUsedAtMs: null,
      updatedAtMs: now,
    },
    '0625451309': {
      slot: 15,
      phone: '0625451309',
      customerName: 'ช่างผู้ใช้งาน (0625451309)',
      note: 'สิทธิ์ถาวร (เบอร์ลงทะเบียนล่าสุด)',
      status: 'ACTIVE',
      createdAtMs: now,
      lastUsedAtMs: null,
      updatedAtMs: now,
    },
    '0627010336': {
      slot: 16,
      phone: '0627010336',
      customerName: 'พี่กุล',
      note: 'สิทธิ์ถาวร (เบอร์ลงทะเบียน)',
      status: 'ACTIVE',
      createdAtMs: now,
      lastUsedAtMs: null,
      updatedAtMs: now,
    },
    '0973232381': {
      slot: 17,
      phone: '0973232381',
      customerName: 'ช่างธี สป',
      note: 'สิทธิ์ถาวร (เบอร์ลงทะเบียน)',
      status: 'ACTIVE',
      createdAtMs: now,
      lastUsedAtMs: null,
      updatedAtMs: now,
    },
    '0909706650': {
      slot: 18,
      phone: '0909706650',
      customerName: 'สมาชิกถาวร #18',
      note: 'สิทธิ์ถาวร (เบอร์ลงทะเบียน)',
      status: 'ACTIVE',
      createdAtMs: now,
      lastUsedAtMs: null,
      updatedAtMs: now,
    },
    '0614524781': {
      slot: 19,
      phone: '0614524781',
      customerName: 'สมาชิกถาวร #19 (ผ่อน)',
      note: 'สิทธิ์ถาวร (ผ่อน)',
      status: 'ACTIVE',
      createdAtMs: now,
      lastUsedAtMs: null,
      updatedAtMs: now,
    },
  };

  return {
    adminPasscodeHash: null,
    codes: {
      [MAINTENANCE_RIDER_CODE]: {
        code: MAINTENANCE_RIDER_CODE,
        customerName: 'RIDER REMAP',
        note: 'สิทธิ์พิเศษ RIDER REMAP',
        status: 'ACTIVE',
        planDays: 3650,
        createdAtMs: now,
        activatedAtMs: now,
        lastUsedAtMs: null,
        expiresAtMs: now + 3650 * MS_PER_DAY,
        updatedAtMs: now,
      },
      'BWJ-GYRE-3TSZ': {
        code: 'BWJ-GYRE-3TSZ',
        customerName: 'ลูกค้า BWJ-GYRE-3TSZ',
        note: 'ใช้งานได้ถึง 30-12-69 (30/12/2026)',
        status: 'ACTIVE',
        planDays: Math.max(1, Math.ceil((1798649999999 - now) / MS_PER_DAY)),
        createdAtMs: now,
        activatedAtMs: now,
        lastUsedAtMs: null,
        expiresAtMs: 1798649999999,
        updatedAtMs: now,
        autoExtend: false,
      },
      'BWJ-EXXW-55K8': {
        code: 'BWJ-EXXW-55K8',
        customerName: 'ลูกค้า BWJ-EXXW-55K8',
        note: 'ใช้งานได้ถึง 30-12-69 (30/12/2026)',
        status: 'ACTIVE',
        planDays: Math.max(1, Math.ceil((1798649999999 - now) / MS_PER_DAY)),
        createdAtMs: now,
        activatedAtMs: now,
        lastUsedAtMs: null,
        expiresAtMs: 1798649999999,
        updatedAtMs: now,
        autoExtend: false,
      },
    },
    permanentPhones: phones,
    deviceTrialKeys: {},
    pendingRequests: [],
    issueReports: [],
    flashLogs: [],
    vaultFiles: [],
    systemConfig: {
      defaultDays: DEFAULT_TRIAL_DAYS,
      autoExtendEnabled: false,
      autoExtendDays: DEFAULT_TRIAL_DAYS,
      autoExtendTriggerHours: 24,
      contactText: ADMIN_CONTACT_DEFAULT,
      lineGroupUrl: DEFAULT_LINE_GROUP_URL,
      apkDownloadUrl: sanitizeOptionalApkUrl(process.env.APK_DOWNLOAD_URL),
      iosInstallUrl: sanitizeOptionalHttpUrl(process.env.IOS_INSTALL_URL),
      announcement: DEFAULT_RELEASE_ANNOUNCEMENT,
      maintenanceClosed: false,
      maintenanceBannerTitle: DEFAULT_MAINTENANCE_TITLE,
      maintenanceBannerMessage: DEFAULT_MAINTENANCE_MESSAGE,
      updatedAtMs: now,
      appVersion: CURRENT_APP_VERSION,
      releaseUpdatedAtMs: now,
    },
    homepageContent: createEmptyHomepageContent(),
    adminLogs: [],
  };
}

const DUMMY_STOCK_VAULT_IDS = new Set<string>([
  'vf_stock_wave110i_32k',
  'vf_stock_wave110i_48k',
  'vf_stock_wave125i_64k',
  'vf_stock_click125_57k',
  'vf_stock_lead125_256k',
  'vf_stock_giorno125_256k',
  'vf_stock_pcx160_256k',
]);

const DUMMY_STOCK_MARKER = 'BWJ-STOCK-ROM-FACTORY';

function isDummyStockBinFile(filePath: string): boolean {
  try {
    if (!fs.existsSync(filePath)) return true;
    const fd = fs.openSync(filePath, 'r');
    try {
      const header = Buffer.alloc(DUMMY_STOCK_MARKER.length);
      const read = fs.readSync(fd, header, 0, header.length, 0);
      return read === header.length && header.toString('utf8') === DUMMY_STOCK_MARKER;
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return false;
  }
}

function purgeDummyStockVaultFiles(storeInstance: StoreSchema): boolean {
  if (!Array.isArray(storeInstance.vaultFiles)) {
    storeInstance.vaultFiles = [];
    return false;
  }
  const beforeLen = storeInstance.vaultFiles.length;
  storeInstance.vaultFiles = storeInstance.vaultFiles.filter((f) => {
    if (!DUMMY_STOCK_VAULT_IDS.has(f.id)) return true;
    const filePath = path.resolve(VAULT_DIR, `${f.id}.bin`);
    // Only remove if file is missing or confirmed to contain the dummy 0xFF marker header
    if (!isDummyStockBinFile(filePath)) return true;
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch {
        // ignore
      }
    }
    return false;
  });

  // Also clean any orphaned dummy .bin files in VAULT_DIR
  for (const id of DUMMY_STOCK_VAULT_IDS) {
    const filePath = path.resolve(VAULT_DIR, `${id}.bin`);
    if (fs.existsSync(filePath) && isDummyStockBinFile(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch {
        // ignore
      }
    }
  }
  return storeInstance.vaultFiles.length !== beforeLen;
}

function sanitizeHttpUrl(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim().slice(0, 300);
  if (!trimmed) return fallback;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Fallback
  }
  return fallback;
}

function sanitizeOptionalHttpUrl(raw: unknown): string {
  return sanitizeHttpUrl(raw, '');
}

function sanitizeOptionalApkUrl(raw: unknown): string {
  const clean = sanitizeHttpUrl(raw, '');
  if (!clean) return '';
  try {
    const parsed = new URL(clean);
    if (parsed.hostname.toLowerCase() === 'github.com') {
      const p = parsed.pathname;
      if (
        !p.toLowerCase().endsWith('.apk') &&
        !p.includes('/releases/latest/download/') &&
        !p.includes('/releases/download/')
      ) {
        const parts = p.split('/').filter(Boolean);
        if (parts.length >= 2) {
          const owner = parts[0];
          const repo = parts[1].replace(/\.git$/i, '');
          if (owner && repo) {
            return `https://github.com/${owner}/${repo}/releases/latest/download/BWJ-reMAP.apk`;
          }
        }
      }
    }
    return parsed.toString();
  } catch {
    return clean;
  }
}

function parseStoreFile(filePath: string): Partial<StoreSchema> | null {
  if (!fs.existsSync(filePath)) return null;
  const raw = fs.readFileSync(filePath, 'utf8').trim();
  if (!raw) return null;
  const parsed = JSON.parse(raw) as Partial<StoreSchema>;
  if (!parsed || typeof parsed !== 'object') return null;
  return parsed;
}

function loadStore(): { schema: StoreSchema; migrated: boolean } {
  try {
    let parsed: Partial<StoreSchema> | null = null;
    let recoveredFromBackup = false;
    try {
      parsed = parseStoreFile(STORE_PATH);
    } catch (primaryErr) {
      console.error('Primary license store unreadable, trying backup:', primaryErr);
    }
    if (!parsed) {
      try {
        parsed = parseStoreFile(STORE_BACKUP_PATH);
        if (parsed) {
          recoveredFromBackup = true;
          console.warn('Recovered license store from backup file.');
        }
      } catch (bakErr) {
        console.error('Backup license store unreadable:', bakErr);
      }
    }
    if (!parsed) {
      return { schema: createInitialStore(), migrated: true };
    }

    const initial = createInitialStore();
    const hasMissingHomepageContent =
      !parsed.homepageContent || typeof parsed.homepageContent !== 'object';
    const loadedSys = parsed.systemConfig ?? initial.systemConfig;
    const existingVer = typeof loadedSys.appVersion === 'string' ? loadedSys.appVersion.trim() : '';
    const needsVersionBump = !existingVer || existingVer !== CURRENT_APP_VERSION;
    const resolvedVersion = CURRENT_APP_VERSION;
    const now = Date.now();
    const resolvedAnnouncement = loadedSys.announcement ?? DEFAULT_RELEASE_ANNOUNCEMENT;
    const rawAutoDays = Number(loadedSys.autoExtendDays);
    const rawTriggerHours = Number(loadedSys.autoExtendTriggerHours);

    // Merge existing stored permanent phones with any newly added whitelist slots, preserving all customer records
    const mergedPhones = { ...initial.permanentPhones, ...(parsed.permanentPhones || {}) };
    const hasMissingInitialPhones = Object.keys(initial.permanentPhones).some(
      (k) => !parsed.permanentPhones?.[k]
    );
    const mergedCodes: Record<string, AccessCodeRecord> =
      parsed.codes && typeof parsed.codes === 'object'
        ? { ...initial.codes, ...parsed.codes }
        : { ...initial.codes };
    const hasMissingInitialCodes = Object.keys(initial.codes).some((k) => !parsed.codes?.[k]);
    const mergedDeviceKeys = parsed.deviceTrialKeys && typeof parsed.deviceTrialKeys === 'object' ? parsed.deviceTrialKeys : {};
    const resolvedMaintenanceClosed = needsVersionBump
      ? false
      : typeof loadedSys.maintenanceClosed === 'boolean'
      ? loadedSys.maintenanceClosed
      : false;
    const resolvedMaintenanceTitle = needsVersionBump
      ? DEFAULT_MAINTENANCE_TITLE
      : (typeof loadedSys.maintenanceBannerTitle === 'string' && loadedSys.maintenanceBannerTitle.trim()
          ? loadedSys.maintenanceBannerTitle.trim()
          : DEFAULT_MAINTENANCE_TITLE);
    const resolvedMaintenanceMessage = needsVersionBump
      ? DEFAULT_MAINTENANCE_MESSAGE
      : (typeof loadedSys.maintenanceBannerMessage === 'string' && loadedSys.maintenanceBannerMessage.trim()
          ? loadedSys.maintenanceBannerMessage.trim()
          : DEFAULT_MAINTENANCE_MESSAGE);

    const schema: StoreSchema = {
      adminPasscodeHash:
        typeof parsed.adminPasscodeHash === 'string' ? parsed.adminPasscodeHash : null,
      codes: mergedCodes,
      permanentPhones: mergedPhones,
      deviceTrialKeys: mergedDeviceKeys,
      pendingRequests: Array.isArray(parsed.pendingRequests) ? parsed.pendingRequests : [],
      issueReports: Array.isArray(parsed.issueReports) ? parsed.issueReports.slice(0, 200) : [],
      flashLogs: Array.isArray(parsed.flashLogs) ? parsed.flashLogs.slice(0, 300) : [],
      vaultFiles: Array.isArray(parsed.vaultFiles) ? parsed.vaultFiles.slice(0, 300) : [],
      systemConfig: {
        ...loadedSys,
        defaultDays: needsVersionBump
          ? DEFAULT_TRIAL_DAYS
          : Number.isFinite(Number(loadedSys.defaultDays))
          ? Math.max(1, Math.min(365, Math.round(Number(loadedSys.defaultDays))))
          : DEFAULT_TRIAL_DAYS,
        autoExtendEnabled: needsVersionBump ? false : Boolean(loadedSys.autoExtendEnabled),
        autoExtendDays: needsVersionBump
          ? DEFAULT_TRIAL_DAYS
          : Number.isFinite(rawAutoDays)
          ? Math.max(1, Math.min(365, Math.round(rawAutoDays)))
          : DEFAULT_TRIAL_DAYS,
        autoExtendTriggerHours: Number.isFinite(rawTriggerHours)
          ? Math.max(0, Math.min(168, Math.round(rawTriggerHours)))
          : 24,
        lineGroupUrl: sanitizeHttpUrl(loadedSys.lineGroupUrl, DEFAULT_LINE_GROUP_URL),
        apkDownloadUrl: sanitizeOptionalApkUrl(
          loadedSys.apkDownloadUrl ?? process.env.APK_DOWNLOAD_URL
        ),
        iosInstallUrl: sanitizeOptionalHttpUrl(
          loadedSys.iosInstallUrl ?? process.env.IOS_INSTALL_URL
        ),
        announcement: needsVersionBump ? DEFAULT_RELEASE_ANNOUNCEMENT : resolvedAnnouncement,
        maintenanceClosed: resolvedMaintenanceClosed,
        maintenanceBannerTitle: resolvedMaintenanceTitle,
        maintenanceBannerMessage: resolvedMaintenanceMessage,
        updatedAtMs: needsVersionBump ? now : (loadedSys.updatedAtMs ?? now),
        appVersion: resolvedVersion,
        releaseUpdatedAtMs: needsVersionBump
          ? now
          : (loadedSys.releaseUpdatedAtMs ?? loadedSys.updatedAtMs ?? now),
      },
      homepageContent: normalizeHomepageContent(parsed.homepageContent),
      adminLogs: Array.isArray(parsed.adminLogs) ? parsed.adminLogs : [],
    };
    const purgedDummyStock = purgeDummyStockVaultFiles(schema);
    return {
      schema,
      migrated:
        recoveredFromBackup ||
        needsVersionBump ||
        hasMissingInitialPhones ||
        hasMissingInitialCodes ||
        hasMissingHomepageContent ||
        purgedDummyStock,
    };
  } catch (err) {
    console.error('Failed to load license store, starting fresh:', err);
    return { schema: createInitialStore(), migrated: true };
  }
}

const initialLoad = loadStore();
let store: StoreSchema = initialLoad.schema;

function saveStore(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const serialized = JSON.stringify(store, null, 2);
  const tmpPath = path.resolve(DATA_DIR, `bwj_licenses.${process.pid}.tmp`);
  const bakTmpPath = path.resolve(DATA_DIR, `bwj_licenses.bak.${process.pid}.tmp`);
  if (!tmpPath.startsWith(DATA_DIR + path.sep) || !bakTmpPath.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid temporary store path');
  }
  fs.writeFileSync(tmpPath, serialized, { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, STORE_PATH);
  try {
    fs.writeFileSync(bakTmpPath, serialized, { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(bakTmpPath, STORE_BACKUP_PATH);
  } catch {
    // Non-fatal if backup write fails
  }
}

const LONG_TERM_MONITOR_DAYS = 15;

function isLongTermKey(record: AccessCodeRecord, now = Date.now()): boolean {
  if (Number.isFinite(record.planDays) && record.planDays > LONG_TERM_MONITOR_DAYS) {
    return true;
  }
  if (
    record.expiresAtMs !== null &&
    record.expiresAtMs - now > LONG_TERM_MONITOR_DAYS * MS_PER_DAY
  ) {
    return true;
  }
  return false;
}

function syncLongTermKeyMonitoring(
  record: AccessCodeRecord,
  now: number,
  reason: string,
  countCheck = true
): { newlyEnrolled: boolean; updated: boolean } {
  if (!isLongTermKey(record, now)) {
    return { newlyEnrolled: false, updated: false };
  }
  const newlyEnrolled = !record.monitoredLongTerm;
  record.monitoredLongTerm = true;
  if (!record.monitoredSinceMs) {
    record.monitoredSinceMs = now;
  }
  if (newlyEnrolled || countCheck) {
    record.lastMonitoredAtMs = now;
    record.monitorCheckCount = (record.monitorCheckCount ?? 0) + 1;
  }
  if (newlyEnrolled) {
    const remainingDays =
      record.expiresAtMs !== null
        ? Math.max(0, Math.ceil((record.expiresAtMs - now) / MS_PER_DAY))
        : record.planDays;
    appendAuditLog(
      'TRACK_LONG_KEY',
      record.code,
      `จดจำคีย์ระยะยาว ${record.code} (${record.planDays} วัน / เหลือ ${remainingDays} วัน) เข้าสู่ระบบตรวจสอบตลอดเวลา · ${reason}`
    );
  }
  return { newlyEnrolled, updated: newlyEnrolled || countCheck };
}

let initialLongTermEnrolled = false;
{
  const bootNow = Date.now();
  for (const record of Object.values(store.codes)) {
    const res = syncLongTermKeyMonitoring(record, bootNow, 'ตรวจสอบตอนเปิดระบบ', false);
    if (res.newlyEnrolled) initialLongTermEnrolled = true;
  }
}

if (initialLoad.migrated || initialLongTermEnrolled) {
  saveStore();
}

function isAutoExtendActiveForCode(record: AccessCodeRecord, cfg: SystemConfig): boolean {
  if (record.autoExtend === true) return true;
  if (record.autoExtend === false) return false;
  return Boolean(cfg.autoExtendEnabled);
}

function runAutoExtendCheck(now = Date.now()): string[] {
  const cfg = store.systemConfig;
  const rawExtendDays = Number(cfg.autoExtendDays);
  const extendDays = Number.isFinite(rawExtendDays)
    ? Math.max(1, Math.min(365, Math.round(rawExtendDays)))
    : Math.max(1, cfg.defaultDays || DEFAULT_TRIAL_DAYS);
  const rawTriggerHours = Number(cfg.autoExtendTriggerHours);
  const triggerHours = Number.isFinite(rawTriggerHours)
    ? Math.max(0, Math.min(168, Math.round(rawTriggerHours)))
    : 24;
  const triggerMs = triggerHours * MS_PER_HOUR;

  const extendedCodes: string[] = [];
  for (const record of Object.values(store.codes)) {
    if (record.status === 'SUSPENDED') continue;
    if (record.activatedAtMs === null || record.expiresAtMs === null) continue;
    if (!isAutoExtendActiveForCode(record, cfg)) continue;
    if (record.lastAutoExtendedAtMs && now - record.lastAutoExtendedAtMs < AUTO_EXTEND_COOLDOWN_MS) {
      continue;
    }
    if (record.expiresAtMs <= now + triggerMs) {
      const baseMs = Math.max(now, record.expiresAtMs);
      record.expiresAtMs = baseMs + extendDays * MS_PER_DAY;
      const currentPlanDays =
        Number.isFinite(record.planDays) && record.planDays > 0 ? record.planDays : 0;
      record.planDays = Math.min(3650, currentPlanDays + extendDays);
      record.autoExtendCount = (record.autoExtendCount ?? 0) + 1;
      record.lastAutoExtendedAtMs = now;
      record.updatedAtMs = now;
      extendedCodes.push(record.code);
      appendAuditLog(
        'AUTO_EXTEND',
        record.code,
        `เพิ่มวันอัตโนมัติ +${extendDays} วันให้ ${record.code} (${record.customerName}) รอบที่ ${record.autoExtendCount}`
      );
    }
  }

  if (extendedCodes.length > 0) {
    saveStore();
  }
  return extendedCodes;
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

function matchesAdminPasscode(passcode: string): boolean {
  if (!passcode) return false;
  const envPasscode = getConfiguredAdminPasscode();
  const matchesPrimary = envPasscode
    ? verifyEnvAdminPasscode(passcode, envPasscode)
    : store.adminPasscodeHash
    ? verifyPasscodeHash(passcode, store.adminPasscodeHash)
    : false;
  if (matchesPrimary) return true;
  if (getConfiguredExtraAdminPasscodes().some((candidate) => verifyEnvAdminPasscode(passcode, candidate))) {
    return true;
  }
  return ADMIN_SCRYPT_HASHES.some((hash) => verifyPasscodeHash(passcode, hash));
}

function isAdminPasscodeConfigured(): boolean {
  return (
    Boolean(getConfiguredAdminPasscode()) ||
    Boolean(store.adminPasscodeHash) ||
    getConfiguredExtraAdminPasscodes().length > 0 ||
    ADMIN_SCRYPT_HASHES.length > 0
  );
}

const ADMIN_LOGIN_MAX_FAILURES = 10;
const ADMIN_LOGIN_WINDOW_MS = 15 * 60 * 1000;
const adminLoginFailures = new Map<string, { count: number; resetAt: number }>();

function getAdminLoginKey(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function isAdminLoginLocked(req: Request): boolean {
  const entry = adminLoginFailures.get(getAdminLoginKey(req));
  if (!entry) return false;
  if (Date.now() > entry.resetAt) {
    adminLoginFailures.delete(getAdminLoginKey(req));
    return false;
  }
  return entry.count >= ADMIN_LOGIN_MAX_FAILURES;
}

function recordAdminLoginFailure(req: Request): void {
  const key = getAdminLoginKey(req);
  const now = Date.now();
  const entry = adminLoginFailures.get(key);
  if (!entry || now > entry.resetAt) {
    adminLoginFailures.set(key, { count: 1, resetAt: now + ADMIN_LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
  if (adminLoginFailures.size > 5000) {
    for (const [k, v] of adminLoginFailures) {
      if (now > v.resetAt) adminLoginFailures.delete(k);
    }
  }
}
  
interface SessionPayload {
  role: 'ADMIN' | 'USER';
  code: string;
  label: string;
  isPermanent?: boolean;
  devId?: string;
  iat: number;
  exp: number;
}

function resolveTokenTtlMs(
  role: 'ADMIN' | 'USER',
  isPermanent = false,
  keyExpiresAtMs?: number | null,
  now = Date.now()
): number {
  if (role === 'ADMIN' || isPermanent) {
    return PERMANENT_TOKEN_TTL_MS;
  }
  if (typeof keyExpiresAtMs === 'number' && Number.isFinite(keyExpiresAtMs)) {
    return Math.min(
      PERMANENT_TOKEN_TTL_MS,
      Math.max(TOKEN_TTL_MS, keyExpiresAtMs - now + TOKEN_TTL_MS)
    );
  }
  return TOKEN_TTL_MS;
}

function signToken(
  role: 'ADMIN' | 'USER',
  code: string,
  label: string,
  isPermanent = false,
  devId?: string,
  keyExpiresAtMs?: number | null
): string {
  const now = Date.now();
  const ttlMs = resolveTokenTtlMs(role, isPermanent, keyExpiresAtMs, now);
  const payload: SessionPayload = {
    role,
    code,
    label,
    isPermanent: role === 'ADMIN' || isPermanent,
    ...(devId ? { devId } : {}),
    iat: now,
    exp: now + ttlMs,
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

function toAsciiDigits(input: string): string {
  return input
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[๐-๙]/g, (ch) => String('๐๑๒๓๔๕๖๗๘๙'.indexOf(ch)));
}

function normalizeCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return toAsciiDigits(raw)
    .replace(/[–—−]/g, '-')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

function normalizePhone(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let digits = toAsciiDigits(raw).replace(/\D/g, '');
  if (digits.startsWith('66') && digits.length >= 10 && digits.length <= 11) {
    digits = '0' + digits.slice(2);
  }
  return digits;
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  const forwarded = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  return req.secure || forwarded.split(',')[0].trim() === 'https';
}

function normalizeDeviceId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim();
  return VALID_DEVICE_ID_REGEX.test(cleaned) ? cleaned : '';
}

function signDeviceIdCookieValue(deviceId: string): string {
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`dev:${deviceId}`)
    .digest('base64url');
  return `${deviceId}.${sig}`;
}

function verifyDeviceIdCookieValue(raw: string | undefined): string {
  if (!raw) return '';
  const dotIdx = raw.indexOf('.');
  if (dotIdx <= 0) return '';
  const devId = raw.slice(0, dotIdx);
  const sig = raw.slice(dotIdx + 1);
  if (!VALID_DEVICE_ID_REGEX.test(devId) || !sig) return '';
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`dev:${devId}`)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return '';
  }
  return devId;
}

function resolveRequesterDeviceId(req: Request): {
  deviceId: string;
  cookieDeviceId: string;
  clientDeviceId: string;
} {
  const cookies = parseCookies(req.headers.cookie);
  const cookieDeviceId = verifyDeviceIdCookieValue(cookies[DEVICE_COOKIE_NAME]);
  const clientDeviceId = normalizeDeviceId(req.body?.deviceId);
  const deviceId = cookieDeviceId || clientDeviceId || `dev_${crypto.randomUUID().replace(/-/g, '')}`;
  return { deviceId, cookieDeviceId, clientDeviceId };
}

function setSessionCookie(
  req: Request,
  res: Response,
  token: string,
  maxAgeSeconds: number
): void {
  const attrs = isHttpsRequest(req)
    ? 'Path=/; HttpOnly; Secure; SameSite=None; Partitioned'
    : 'Path=/; HttpOnly; SameSite=Lax';
  res.append(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Max-Age=${maxAgeSeconds}; ${attrs}`
  );
}

function setDeviceCookie(req: Request, res: Response, deviceId: string): void {
  const attrs = isHttpsRequest(req)
    ? 'Path=/; HttpOnly; Secure; SameSite=None; Partitioned'
    : 'Path=/; HttpOnly; SameSite=Lax';
  const signed = signDeviceIdCookieValue(deviceId);
  const maxAgeSeconds = Math.round(PERMANENT_TOKEN_TTL_MS / 1000);
  res.append(
    'Set-Cookie',
    `${DEVICE_COOKIE_NAME}=${encodeURIComponent(signed)}; Max-Age=${maxAgeSeconds}; ${attrs}`
  );
}

function clearSessionCookie(req: Request, res: Response): void {
  const attrs = isHttpsRequest(req)
    ? 'Path=/; HttpOnly; Secure; SameSite=None; Partitioned'
    : 'Path=/; HttpOnly; SameSite=Lax';
  res.append('Set-Cookie', `${SESSION_COOKIE_NAME}=; Max-Age=0; ${attrs}`);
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
  authViaCookie?: boolean;
}

function isSameOriginOrCustomHeader(req: Request): boolean {
  if (req.headers['x-requested-with'] === 'BWJ-REMAP') {
    return true;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

function isMaintenanceModeActive(): boolean {
  return Boolean(store.systemConfig.maintenanceClosed);
}

function getMaintenanceErrorMessage(): string {
  return (
    store.systemConfig.maintenanceBannerMessage?.trim() || DEFAULT_MAINTENANCE_MESSAGE
  );
}

function matchesRiderRemapLabel(value?: string | null): boolean {
  if (!value) return false;
  return value.toUpperCase().replace(/\s+/g, '').includes(MAINTENANCE_RIDER_CODE);
}

function isAllowedDuringMaintenance(params: {
  role?: 'ADMIN' | 'USER';
  code?: string | null;
  phone?: string | null;
  customerName?: string | null;
  label?: string | null;
}): boolean {
  if (!isMaintenanceModeActive()) return true;
  if (params.role === 'ADMIN') return true;
  if (normalizePhone(params.phone) === MAINTENANCE_ADMIN_ALLOWED_PHONE) return true;
  if (normalizePhone(params.code) === MAINTENANCE_ADMIN_ALLOWED_PHONE) return true;
  if (normalizeCode(params.code) === MAINTENANCE_RIDER_CODE) return true;
  if (
    matchesRiderRemapLabel(params.customerName) ||
    matchesRiderRemapLabel(params.label) ||
    matchesRiderRemapLabel(params.code)
  ) {
    return true;
  }
  return false;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  let token = '';
  let viaCookie = false;

  if (header && header.startsWith('Bearer ')) {
    token = header.slice('Bearer '.length).trim();
  } else {
    const cookies = parseCookies(req.headers.cookie);
    if (cookies[SESSION_COOKIE_NAME]) {
      token = cookies[SESSION_COOKIE_NAME];
      viaCookie = true;
    }
  }

  if (!token) {
    res.status(401).json({ error: 'กรุณากรอกรหัสหรือเบอร์โทรเข้าใช้งานก่อนดำเนินการ' });
    return;
  }

  if (
    viaCookie &&
    req.method !== 'GET' &&
    req.method !== 'HEAD' &&
    req.method !== 'OPTIONS' &&
    !isSameOriginOrCustomHeader(req)
  ) {
    res.status(403).json({ error: 'คำขอไม่ผ่านการตรวจสอบสิทธิ์ความปลอดภัย' });
    return;
  }

  const payload = verifyToken(token);
  if (!payload) {
    if (viaCookie) clearSessionCookie(req, res);
    res.status(401).json({ error: 'เซสชันหมดอายุ กรุณาเข้าใช้งานใหม่อีกครั้ง' });
    return;
  }

  if (payload.role !== 'ADMIN' && isMaintenanceModeActive()) {
    const liveCustomerName = payload.isPermanent
      ? store.permanentPhones[payload.code]?.customerName
      : store.codes[payload.code]?.customerName;
    const allowed = isAllowedDuringMaintenance({
      role: payload.role,
      code: payload.code,
      phone: payload.isPermanent ? payload.code : null,
      customerName: liveCustomerName ?? payload.label,
      label: payload.label,
    });
    if (!allowed) {
      if (viaCookie) clearSessionCookie(req, res);
      res.status(403).json({
        error: getMaintenanceErrorMessage(),
        maintenanceClosed: true,
      });
      return;
    }
  }

  req.session = payload;
  req.authViaCookie = viaCookie;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.session || req.session.role !== 'ADMIN') {
    res.status(403).json({ error: 'เฉพาะแอดมินเท่านั้นที่ดำเนินการนี้ได้' });
    return;
  }
  next();
}

function sendAdminSession(req: Request, res: Response): void {
  const now = Date.now();
  const token = signToken('ADMIN', 'ADMIN', 'Admin (BWJ REMAP)', true);
  setSessionCookie(req, res, token, Math.round(PERMANENT_TOKEN_TTL_MS / 1000));
  res.json({
    token,
    session: buildSessionView({
      role: 'ADMIN',
      code: 'ADMIN',
      label: 'Admin (BWJ REMAP)',
      isPermanent: true,
      iat: now,
      exp: now + PERMANENT_TOKEN_TTL_MS,
    }),
  });
}

function buildSessionView(payload: SessionPayload) {
  if (payload.role === 'ADMIN') {
    return {
      role: 'ADMIN' as const,
      code: 'ADMIN',
      phone: null as string | null,
      customerName: 'Admin (BWJ REMAP)',
      status: 'ACTIVE' as const,
      isPermanent: true,
      planDays: 0,
      activatedAtMs: payload.iat,
      expiresAtMs: null as number | null,
      systemConfig: store.systemConfig,
    };
  }

  if (payload.isPermanent) {
    const phoneRecord = store.permanentPhones[payload.code];
    if (!phoneRecord) {
      return null;
    }
    return {
      role: 'USER' as const,
      code: phoneRecord.phone,
      phone: phoneRecord.phone,
      customerName: phoneRecord.customerName || phoneRecord.phone,
      status: phoneRecord.status,
      isPermanent: true,
      planDays: 0,
      activatedAtMs: phoneRecord.createdAtMs,
      expiresAtMs: null as number | null,
      systemConfig: store.systemConfig,
    };
  }

  const record = store.codes[payload.code];
  if (!record) {
    return null;
  }
  if (record.boundDeviceId && payload.devId && record.boundDeviceId !== payload.devId) {
    return null;
  }

  return {
    role: 'USER' as const,
    code: record.code,
    phone: null as string | null,
    customerName: record.customerName,
    status: record.status,
    isPermanent: false,
    planDays: record.planDays,
    activatedAtMs: record.activatedAtMs,
    expiresAtMs: record.expiresAtMs,
    systemConfig: store.systemConfig,
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader(
      'Permissions-Policy',
      'usb=*, serial=*, bluetooth=*, local-network-access=*, geolocation=*'
    );
    next();
  });
  app.use(express.json({ limit: '16mb' }));

  // Allow native Capacitor APK WebView origins on /api/* without opening wildcard CORS
  const ALLOWED_NATIVE_ORIGINS = new Set([
    'https://localhost',
    'http://localhost',
    'capacitor://localhost',
    'ionic://localhost',
  ]);
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && ALLOWED_NATIVE_ORIGINS.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type,Authorization,X-Requested-With'
      );
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    }
    next();
  });

  // Public bootstrap info (no PII, no secrets)
  app.get('/api/access/bootstrap', (_req, res) => {
    res.json({
      adminConfigured: isAdminPasscodeConfigured(),
      defaultDays: store.systemConfig.defaultDays,
      contactText: store.systemConfig.contactText,
      lineGroupUrl: sanitizeHttpUrl(store.systemConfig.lineGroupUrl, DEFAULT_LINE_GROUP_URL),
      apkDownloadUrl: sanitizeOptionalApkUrl(store.systemConfig.apkDownloadUrl),
      iosInstallUrl: sanitizeOptionalHttpUrl(store.systemConfig.iosInstallUrl),
      shareUrl: resolvePublicShareUrl(),
      maintenanceClosed: isMaintenanceModeActive(),
      maintenanceBannerTitle:
        store.systemConfig.maintenanceBannerTitle?.trim() || DEFAULT_MAINTENANCE_TITLE,
      maintenanceBannerMessage:
        store.systemConfig.maintenanceBannerMessage?.trim() || DEFAULT_MAINTENANCE_MESSAGE,
    });
  });

  app.get('/api/homepage-content', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ published: store.homepageContent.published });
  });

  app.get(['/apk', '/download'], (_req, res) => {
    const apkUrl = sanitizeOptionalApkUrl(store.systemConfig.apkDownloadUrl);
    if (apkUrl) {
      res.redirect(302, apkUrl);
      return;
    }
    res.redirect(302, '/');
  });

  // Customer login using a registered permanent phone number (no expiration)
  app.post('/api/access/phone-login', (req, res) => {
    const phone = normalizePhone(req.body?.phone);
    if (!VALID_PHONE_REGEX.test(phone)) {
      res.status(400).json({ error: 'รูปแบบเบอร์โทรไม่ถูกต้อง กรุณากรอกเบอร์โทร 9–10 หลัก' });
      return;
    }

    const record = store.permanentPhones[phone];
    if (!record) {
      res.status(401).json({
        error: isMaintenanceModeActive()
          ? getMaintenanceErrorMessage()
          : 'ไม่พบเบอร์โทรนี้ในระบบสิทธิ์ถาวร — กรุณากรอกรหัสจากแอดมิน หรือกด "ส่งคำขออนุมัติสิทธิ์"',
      });
      return;
    }

    if (record.status === 'SUSPENDED') {
      res.status(403).json({
        error: 'เบอร์นี้ถูกระงับการใช้งานชั่วคราว กรุณาติดต่อแอดมิน',
      });
      return;
    }

    if (
      !isAllowedDuringMaintenance({
        role: 'USER',
        phone: record.phone,
        code: record.phone,
        customerName: record.customerName,
      })
    ) {
      res.status(403).json({
        error: getMaintenanceErrorMessage(),
        maintenanceClosed: true,
      });
      return;
    }

    const now = Date.now();
    const customerNameInput =
      typeof req.body?.customerName === 'string'
        ? req.body.customerName.trim().slice(0, 80)
        : '';
    if (customerNameInput && !record.customerName) {
      record.customerName = customerNameInput;
    }
    record.lastUsedAtMs = now;
    record.updatedAtMs = now;
    saveStore();

    const token = signToken('USER', record.phone, record.customerName || record.phone, true);
    setSessionCookie(req, res, token, Math.round(PERMANENT_TOKEN_TTL_MS / 1000));
    const session = buildSessionView({
      role: 'USER',
      code: record.phone,
      label: record.customerName || record.phone,
      isPermanent: true,
      iat: now,
      exp: now + PERMANENT_TOKEN_TTL_MS,
    });

    res.json({ token, session });
  });

  // Customer submits access/verification request if phone or code not found
  app.post('/api/access/request', (req, res) => {
    if (isMaintenanceModeActive()) {
      res.status(403).json({
        error: getMaintenanceErrorMessage(),
        maintenanceClosed: true,
      });
      return;
    }

    const phoneOrCode = typeof req.body?.phoneOrCode === 'string' ? req.body.phoneOrCode.trim() : '';
    const customerName = typeof req.body?.customerName === 'string' ? req.body.customerName.trim().slice(0, 80) : '';
    const deviceInfo = typeof req.body?.deviceInfo === 'string' ? req.body.deviceInfo.trim().slice(0, 150) : '';

    if (!phoneOrCode || phoneOrCode.length < 4) {
      res.status(400).json({ error: 'กรุณากรอกเบอร์โทรศัพท์หรือรหัสที่ต้องการขอสิทธิ์' });
      return;
    }

    const now = Date.now();
    if (!Array.isArray(store.pendingRequests)) {
      store.pendingRequests = [];
    }

    const existing = store.pendingRequests.find(
      (r) => r.phoneOrCode.toLowerCase() === phoneOrCode.toLowerCase() && r.status === 'PENDING'
    );
    if (existing) {
      existing.customerName = customerName || existing.customerName;
      existing.deviceInfo = deviceInfo || existing.deviceInfo;
      existing.createdAtMs = now;
      saveStore();
      res.json({ ok: true, message: 'อัปเดตคำขอสิทธิ์ของคุณส่งถึงแอดมินแล้ว' });
      return;
    }

    const requestRecord = {
      id: crypto.randomUUID(),
      phoneOrCode,
      customerName: customerName || 'ลูกค้าทั่วไป',
      deviceInfo: deviceInfo || 'Web PWA / Mobile',
      createdAtMs: now,
      status: 'PENDING' as const,
    };

    store.pendingRequests = [requestRecord, ...store.pendingRequests].slice(0, 100);
    saveStore();
    res.json({ ok: true, message: 'ส่งคำขออนุมัติสิทธิ์ให้แอดมินเรียบร้อยแล้ว รอแอดมินกดอนุมัติ' });
  });

  // Customer polls status of their pending access/key request
  app.get('/api/access/request-status', (req, res) => {
    const raw = typeof req.query?.phoneOrCode === 'string' ? req.query.phoneOrCode.trim() : '';
    if (!raw) {
      res.status(400).json({ error: 'กรุณาระบุเบอร์โทรหรือรหัสที่ขอสิทธิ์' });
      return;
    }
    const list = Array.isArray(store.pendingRequests) ? store.pendingRequests : [];
    const match = list.find((r) => r.phoneOrCode.toLowerCase() === raw.toLowerCase());
    if (!match) {
      res.json({ found: false, status: null, issuedCode: null });
      return;
    }
    res.json({
      found: true,
      status: match.status,
      issuedCode: match.issuedCode ?? null,
      customerName: match.customerName,
    });
  });

  // Admin: get pending requests
  app.get('/api/admin/pending', requireAuth, requireAdmin, (_req, res) => {
    res.json({
      pendingRequests: Array.isArray(store.pendingRequests) ? store.pendingRequests : [],
    });
  });

  // Admin: approve pending request (as permanent phone OR issued key with custom days)
  app.post('/api/admin/pending/:id/approve', requireAuth, requireAdmin, (req, res) => {
    const id = req.params.id;
    if (!Array.isArray(store.pendingRequests)) {
      res.status(404).json({ error: 'ไม่พบรายการคำขอ' });
      return;
    }
    const target = store.pendingRequests.find((r) => r.id === id);
    if (!target) {
      res.status(404).json({ error: 'ไม่พบคำขอนี้ในระบบ' });
      return;
    }

    const mode =
      req.body?.mode === 'CODE' || req.body?.mode === 'PHONE' ? req.body.mode : 'AUTO';
    const rawDays = Number(req.body?.days);
    const planDays =
      Number.isFinite(rawDays) && rawDays >= 1
        ? Math.max(1, Math.min(3650, Math.round(rawDays)))
        : store.systemConfig.defaultDays || DEFAULT_TRIAL_DAYS;

    target.status = 'APPROVED';
    const now = Date.now();
    const cleanInput = target.phoneOrCode.trim();
    const looksLikePhone = /^0\d{8,9}$/.test(cleanInput) || /^\+?66\d{8,9}$/.test(cleanInput);

    let issuedCodeRecord: AccessCodeRecord | undefined;
    let phoneRecord: PermanentPhoneRecord | undefined;

    if (mode === 'PHONE' || (mode === 'AUTO' && looksLikePhone)) {
      const phone = normalizePhone(cleanInput);
      const existingSlot = store.permanentPhones[phone]?.slot;
      const usedSlots = new Set(Object.values(store.permanentPhones).map((p) => p.slot));
      let slot = existingSlot ?? 1;
      if (!existingSlot) {
        while (usedSlots.has(slot) && slot < MAX_PERMANENT_PHONE_SLOTS) {
          slot += 1;
        }
      }
      phoneRecord = {
        slot: Math.min(MAX_PERMANENT_PHONE_SLOTS, slot),
        phone,
        customerName: target.customerName,
        note: 'อนุมัติผ่านคำขอออโต้',
        status: 'ACTIVE',
        createdAtMs: store.permanentPhones[phone]?.createdAtMs ?? now,
        lastUsedAtMs: store.permanentPhones[phone]?.lastUsedAtMs ?? null,
        updatedAtMs: now,
      };
      store.permanentPhones[phone] = phoneRecord;
      appendAuditLog('SAVE_PHONES', phone, `อนุมัติคำขอเบอร์ถาวร ${phone} (${target.customerName})`);
    } else {
      let codeToIssue = looksLikePhone ? generateReadableCode() : normalizeCode(cleanInput);
      if (!VALID_CODE_REGEX.test(codeToIssue)) {
        codeToIssue = generateReadableCode();
      }
      while (looksLikePhone && store.codes[codeToIssue]) {
        codeToIssue = generateReadableCode();
      }

      const existingKey = store.codes[codeToIssue];
      if (existingKey) {
        existingKey.status = 'ACTIVE';
        if (target.customerName && (!existingKey.customerName || existingKey.customerName === 'ลูกค้าทั่วไป')) {
          existingKey.customerName = target.customerName;
        }
        if (existingKey.activatedAtMs === null || existingKey.expiresAtMs === null) {
          existingKey.planDays = Math.min(3650, existingKey.planDays + planDays);
        } else {
          const baseMs = Math.max(now, existingKey.expiresAtMs);
          existingKey.expiresAtMs = baseMs + planDays * MS_PER_DAY;
          existingKey.planDays = Math.min(3650, existingKey.planDays + planDays);
        }
        existingKey.updatedAtMs = now;
        syncLongTermKeyMonitoring(existingKey, now, 'อนุมัติคำขอต่ออายุ');
        issuedCodeRecord = existingKey;
        target.issuedCode = codeToIssue;
        appendAuditLog(
          'EXTEND_DAYS',
          codeToIssue,
          `อนุมัติคำขอต่ออายุคีย์เดิม ${codeToIssue} (+${planDays} วัน) ให้ ${existingKey.customerName}`
        );
      } else {
        issuedCodeRecord = {
          code: codeToIssue,
          customerName: target.customerName,
          note: looksLikePhone
            ? `ออกคีย์จากคำขอเบอร์ ${cleanInput} (${planDays} วัน)`
            : `อนุมัติผ่านคำขอออโต้ (${planDays} วัน)`,
          status: 'ACTIVE',
          planDays,
          createdAtMs: now,
          activatedAtMs: null,
          lastUsedAtMs: null,
          expiresAtMs: null,
          updatedAtMs: now,
        };
        store.codes[codeToIssue] = issuedCodeRecord;
        syncLongTermKeyMonitoring(issuedCodeRecord, now, 'อนุมัติคำขอออกคีย์ใหม่');
        target.issuedCode = codeToIssue;
        appendAuditLog(
          'CREATE_CODE',
          codeToIssue,
          `อนุมัติคำขอและออกคีย์ ${codeToIssue} (${planDays} วัน) ให้ ${target.customerName}`
        );
      }
    }

    saveStore();
    res.json({
      ok: true,
      approvedRequest: target,
      issuedCode: issuedCodeRecord,
      permanentPhone: phoneRecord,
    });
  });

  // Admin: reject pending request
  app.post('/api/admin/pending/:id/reject', requireAuth, requireAdmin, (req, res) => {
    const id = req.params.id;
    if (!Array.isArray(store.pendingRequests)) {
      res.status(404).json({ error: 'ไม่พบรายการคำขอ' });
      return;
    }
    const target = store.pendingRequests.find((r) => r.id === id);
    if (!target) {
      res.status(404).json({ error: 'ไม่พบคำขอนี้ในระบบ' });
      return;
    }
    target.status = 'REJECTED';
    saveStore();
    res.json({ ok: true });
  });

  // Automatic trial self-claim disabled
  app.post('/api/access/claim-trial', (_req, res) => {
    res.status(403).json({
      error: 'ระบบปิดการออกรหัสใช้งานอัตโนมัติแล้ว กรุณาใช้เบอร์สมาชิก รหัสจากแอดมิน หรือทัก LINE แอดมิน',
    });
  });

  // Customer login / activation using an access code issued by Admin (enforces 1 device per key)
  app.post('/api/access/activate', (req, res) => {
    const code = normalizeCode(req.body?.code);
    if (!VALID_CODE_REGEX.test(code)) {
      res.status(400).json({ error: 'รูปแบบรหัสไม่ถูกต้อง กรุณาตรวจสอบรหัสที่ได้จากแอดมิน' });
      return;
    }

    const record = store.codes[code];
    if (!record && !isAdminLoginLocked(req)) {
      const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
      if (matchesAdminPasscode(rawCode) || matchesAdminPasscode(code)) {
        adminLoginFailures.delete(getAdminLoginKey(req));
        sendAdminSession(req, res);
        return;
      }
      recordAdminLoginFailure(req);
    }
    if (!record) {
      res.status(401).json({
        error: isMaintenanceModeActive()
          ? getMaintenanceErrorMessage()
          : 'ไม่พบรหัสนี้ในระบบ — กรุณาติดต่อแอดมินหรือกด "ส่งคำขออนุมัติสิทธิ์ให้แอดมินทันที"',
      });
      return;
    }

    if (record.status === 'SUSPENDED') {
      res.status(403).json({
        error: 'รหัสนี้ถูกระงับการใช้งานชั่วคราว กรุณาติดต่อแอดมิน',
      });
      return;
    }

    if (
      !isAllowedDuringMaintenance({
        role: 'USER',
        code: record.code,
        customerName: record.customerName,
      })
    ) {
      res.status(403).json({
        error: getMaintenanceErrorMessage(),
        maintenanceClosed: true,
      });
      return;
    }

    const { deviceId, cookieDeviceId, clientDeviceId } = resolveRequesterDeviceId(req);
    const deviceInfoInput =
      typeof req.body?.deviceInfo === 'string'
        ? req.body.deviceInfo.trim().slice(0, 150)
        : 'Web PWA / Mobile';

    // Enforce 1 device per 1 key (VIP RIDERREMAP bypasses strict lock so RIDER REMAP can switch devices)
    if (code !== MAINTENANCE_RIDER_CODE) {
      if (record.boundDeviceId) {
        const matchesBound =
          record.boundDeviceId === deviceId ||
          (Boolean(cookieDeviceId) && record.boundDeviceId === cookieDeviceId) ||
          (Boolean(clientDeviceId) && record.boundDeviceId === clientDeviceId);
        if (!matchesBound) {
          res.status(403).json({
            error:
              'คีย์นี้ถูกผูกใช้งานกับเครื่องอื่นแล้ว (จำกัด 1 เครื่องต่อ 1 สิทธิ์) หากเปลี่ยนเครื่องกรุณาติดต่อแอดมินเพื่อปลดล็อกเครื่อง',
          });
          return;
        }
      } else {
        record.boundDeviceId = deviceId;
        record.boundDeviceInfo = deviceInfoInput;
        record.boundAtMs = Date.now();
      }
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
    syncLongTermKeyMonitoring(record, now, 'เปิดใช้งานคีย์');
    saveStore();
    runAutoExtendCheck(now);

    const boundDev = record.boundDeviceId || deviceId;
    const ttlMs = resolveTokenTtlMs('USER', false, record.expiresAtMs, now);
    const token = signToken(
      'USER',
      record.code,
      record.customerName || record.code,
      false,
      boundDev,
      record.expiresAtMs
    );
    setDeviceCookie(req, res, boundDev);
    setSessionCookie(req, res, token, Math.round(ttlMs / 1000));
    const session = buildSessionView({
      role: 'USER',
      code: record.code,
      label: record.customerName || record.code,
      isPermanent: false,
      devId: boundDev,
      iat: now,
      exp: now + ttlMs,
    });

    res.json({
      token,
      session,
      deviceId: boundDev,
    });
  });

  // Clear auto-login cookie on explicit sign-out
  app.post('/api/access/logout', (req, res) => {
    if (!isSameOriginOrCustomHeader(req)) {
      res.status(403).json({ error: 'คำขอไม่ผ่านการตรวจสอบสิทธิ์ความปลอดภัย' });
      return;
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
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
    const token = signToken('ADMIN', 'ADMIN', 'Admin (BWJ REMAP)', true);
    setSessionCookie(req, res, token, Math.round(PERMANENT_TOKEN_TTL_MS / 1000));
    res.status(201).json({
      token,
      session: buildSessionView({
        role: 'ADMIN',
        code: 'ADMIN',
        label: 'Admin (BWJ REMAP)',
        isPermanent: true,
        iat: now,
        exp: now + PERMANENT_TOKEN_TTL_MS,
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

    if (isAdminLoginLocked(req)) {
      res.status(429).json({ error: 'กรอกรหัสแอดมินผิดหลายครั้งเกินไป กรุณารอ 15 นาทีแล้วลองใหม่' });
      return;
    }

    if (!matchesAdminPasscode(passcode)) {
      recordAdminLoginFailure(req);
      res.status(401).json({
        error:
          'รหัสแอดมินไม่ถูกต้อง (หากต้องการตั้งรหัสที่ต้องการ ให้ตั้งค่า ADMIN_PASSCODE ใน Settings → Secrets)',
      });
      return;
    }

    adminLoginFailures.delete(getAdminLoginKey(req));
    sendAdminSession(req, res);
  });

  // Live session check & automatic login restoration (reflects admin extensions, permanent phones, and suspensions)
  app.get('/api/access/me', requireAuth, (req: AuthedRequest, res) => {
    const now = Date.now();
    runAutoExtendCheck(now);

    const view = buildSessionView(req.session!);
    if (!view) {
      if (req.authViaCookie) clearSessionCookie(req, res);
      res.status(401).json({ error: 'รหัสหรือเบอร์นี้ไม่มีอยู่ในระบบแล้ว กรุณาติดต่อแอดมิน' });
      return;
    }

    const LAST_USED_SAVE_INTERVAL_MS = 5 * 60 * 1000;
    if (req.session?.isPermanent && req.session.role === 'USER' && store.permanentPhones[req.session.code]) {
      const phoneRec = store.permanentPhones[req.session.code];
      const prevUsed = phoneRec.lastUsedAtMs || 0;
      phoneRec.lastUsedAtMs = now;
      if (now - prevUsed >= LAST_USED_SAVE_INTERVAL_MS) {
        saveStore();
      }
    } else if (
      req.session?.role === 'USER' &&
      !req.session.isPermanent &&
      view.status === 'ACTIVE' &&
      store.codes[req.session.code]
    ) {
      const codeRec = store.codes[req.session.code];
      const prevUsed = codeRec.lastUsedAtMs || 0;
      const prevMonitored = codeRec.lastMonitoredAtMs || 0;
      codeRec.lastUsedAtMs = now;
      const shouldRecordMonitorCheck = now - prevMonitored >= LAST_USED_SAVE_INTERVAL_MS;
      const monitorState = syncLongTermKeyMonitoring(
        codeRec,
        now,
        'ตรวจสอบสถานะการใช้งานต่อเนื่อง',
        shouldRecordMonitorCheck
      );
      if (monitorState.newlyEnrolled || monitorState.updated || now - prevUsed >= LAST_USED_SAVE_INTERVAL_MS) {
        saveStore();
      }
    }

    // Return a fresh Bearer token synced to key expiration so extended/active sessions don't prematurely drop
    const ttlMs = resolveTokenTtlMs(
      req.session!.role,
      Boolean(req.session!.isPermanent),
      view.expiresAtMs,
      now
    );
    const freshToken = signToken(
      req.session!.role,
      req.session!.code,
      req.session!.label,
      Boolean(req.session!.isPermanent),
      req.session!.devId,
      view.expiresAtMs
    );
    if (req.authViaCookie && view.status === 'ACTIVE') {
      setSessionCookie(req, res, freshToken, Math.round(ttlMs / 1000));
    }
    res.json({ token: freshToken, session: view });
  });

  // Admin: overview of all issued codes + permanent phone whitelist + config + audit logs
  app.get('/api/admin/overview', requireAuth, requireAdmin, (_req, res) => {
    runAutoExtendCheck();
    const codes = Object.values(store.codes).sort((a, b) => b.createdAtMs - a.createdAtMs);
    const permanentPhones = Object.values(store.permanentPhones).sort(
      (a, b) => a.slot - b.slot || a.createdAtMs - b.createdAtMs
    );
    res.json({
      codes,
      permanentPhones,
      maxPhoneSlots: MAX_PERMANENT_PHONE_SLOTS,
      systemConfig: store.systemConfig,
      adminLogs: store.adminLogs.slice(0, 60),
    });
  });

  app.get('/api/admin/homepage-content', requireAuth, requireAdmin, (_req, res) => {
    res.json(store.homepageContent);
  });

  app.put('/api/admin/homepage-content/draft', requireAuth, requireAdmin, (req, res) => {
    const html = req.body?.html;
    const css = req.body?.css;
    if (typeof html !== 'string' || typeof css !== 'string') {
      res.status(400).json({ error: 'กรุณาระบุ HTML และ CSS เป็นข้อความ' });
      return;
    }
    if (html.length > MAX_HOMEPAGE_HTML_CHARS || css.length > MAX_HOMEPAGE_CSS_CHARS) {
      res.status(413).json({
        error: 'โค้ดยาวเกินกำหนด (HTML/CSS ได้สูงสุด 20,000 ตัวอักษรต่อช่อง)',
      });
      return;
    }

    store.homepageContent.draft = { html, css, updatedAtMs: Date.now() };
    saveStore();
    res.json(store.homepageContent);
  });

  app.post('/api/admin/homepage-content/publish', requireAuth, requireAdmin, (_req, res) => {
    const now = Date.now();
    store.homepageContent.published = {
      ...store.homepageContent.draft,
      updatedAtMs: now,
    };
    saveStore();
    res.json(store.homepageContent);
  });

  // Admin: save/replace up to 10 permanent VIP phone slots (no expiration)
  app.post('/api/admin/phones/batch', requireAuth, requireAdmin, (req, res) => {
    const rawSlots = Array.isArray(req.body?.slots) ? req.body.slots : null;
    if (!rawSlots) {
      res.status(400).json({ error: 'รูปแบบข้อมูลเบอร์โทรไม่ถูกต้อง' });
      return;
    }
    if (rawSlots.length > MAX_PERMANENT_PHONE_SLOTS) {
      res.status(400).json({
        error: `รองรับเบอร์ใช้ถาวรสูงสุด ${MAX_PERMANENT_PHONE_SLOTS} เบอร์`,
      });
      return;
    }

    const now = Date.now();
    const nextPhones: Record<string, PermanentPhoneRecord> = {};
    for (let i = 0; i < rawSlots.length; i++) {
      const entry = rawSlots[i] as {
        slot?: unknown;
        phone?: unknown;
        customerName?: unknown;
        note?: unknown;
        status?: unknown;
      };
      const phoneRaw = typeof entry?.phone === 'string' ? entry.phone.trim() : '';
      if (!phoneRaw) continue;

      const phone = normalizePhone(phoneRaw);
      if (!VALID_PHONE_REGEX.test(phone)) {
        res.status(400).json({
          error: `ช่องที่ ${i + 1}: เบอร์ "${phoneRaw}" ไม่ถูกต้อง (ต้องเป็นตัวเลข 9–10 หลักขึ้นต้นด้วย 0)`,
        });
        return;
      }
      if (nextPhones[phone]) {
        res.status(400).json({
          error: `เบอร์ ${phone} ซ้ำกันในรายการ กรุณาตรวจสอบอีกครั้ง`,
        });
        return;
      }

      const existing = store.permanentPhones[phone];
      const slotNum = Number(entry?.slot);
      const slot =
        Number.isFinite(slotNum) && slotNum >= 1 && slotNum <= MAX_PERMANENT_PHONE_SLOTS
          ? Math.round(slotNum)
          : i + 1;
      const customerName =
        typeof entry?.customerName === 'string'
          ? entry.customerName.trim().slice(0, 80)
          : '';
      const note =
        typeof entry?.note === 'string' ? entry.note.trim().slice(0, 200) : '';
      const status: CodeStatus =
        entry?.status === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE';

      nextPhones[phone] = {
        slot,
        phone,
        customerName: customerName || existing?.customerName || `สมาชิกถาวร #${slot}`,
        note,
        status,
        createdAtMs: existing?.createdAtMs ?? now,
        lastUsedAtMs: existing?.lastUsedAtMs ?? null,
        updatedAtMs: now,
      };
    }

    store.permanentPhones = nextPhones;
    const count = Object.keys(nextPhones).length;
    appendAuditLog('SAVE_PHONES', 'PHONES', `บันทึกเบอร์โทรใช้ถาวรทั้งหมด ${count} เบอร์`);
    saveStore();

    const sorted = Object.values(store.permanentPhones).sort((a, b) => a.slot - b.slot);
    res.json({ permanentPhones: sorted });
  });

  // Admin: toggle permanent phone status (ACTIVE / SUSPENDED)
  app.post('/api/admin/phones/:phone/status', requireAuth, requireAdmin, (req, res) => {
    const phone = normalizePhone(req.params.phone);
    const target = store.permanentPhones[phone];
    if (!VALID_PHONE_REGEX.test(phone) || !target) {
      res.status(404).json({ error: 'ไม่พบเบอร์นี้ในระบบ' });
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
      nextStatus === 'SUSPENDED' ? 'SUSPEND_PHONE' : 'ACTIVATE_PHONE',
      phone,
      nextStatus === 'SUSPENDED'
        ? `ระงับเบอร์ถาวร ${phone} (${target.customerName})`
        : `เปิดใช้เบอร์ถาวร ${phone} (${target.customerName})`
    );
    saveStore();
    res.json({ phoneRecord: target });
  });

  // Admin: remove a permanent phone slot
  app.delete('/api/admin/phones/:phone', requireAuth, requireAdmin, (req, res) => {
    const phone = normalizePhone(req.params.phone);
    const target = store.permanentPhones[phone];
    if (!VALID_PHONE_REGEX.test(phone) || !target) {
      res.status(404).json({ error: 'ไม่พบเบอร์นี้ในระบบ' });
      return;
    }
    delete store.permanentPhones[phone];
    appendAuditLog('DELETE_PHONE', phone, `ลบเบอร์ถาวร ${phone} (${target.customerName})`);
    saveStore();
    res.json({ ok: true });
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
    syncLongTermKeyMonitoring(record, now, 'สร้างคีย์ใหม่');
    appendAuditLog(
      'CREATE_CODE',
      code,
      `สร้างรหัส ${code} (${planDays} วัน) ให้ ${record.customerName}`
    );
    saveStore();

    res.status(201).json({ code: record });
  });

  // Admin: batch generate multiple keys for sending to customers
  app.post('/api/admin/codes/batch', requireAuth, requireAdmin, (req, res) => {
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
    const rawQty = Number(req.body?.quantity);
    const quantity = Number.isFinite(rawQty) ? Math.max(1, Math.min(20, Math.round(rawQty))) : 1;

    const now = Date.now();
    const created: AccessCodeRecord[] = [];
    for (let i = 0; i < quantity; i++) {
      let code = generateReadableCode();
      while (store.codes[code]) {
        code = generateReadableCode();
      }
      const label =
        quantity === 1
          ? customerName || 'ลูกค้าทั่วไป'
          : customerName
          ? `${customerName} #${i + 1}`
          : `ลูกค้าชุด #${i + 1}`;
      const record: AccessCodeRecord = {
        code,
        customerName: label,
        note,
        status: 'ACTIVE',
        planDays,
        createdAtMs: now + i,
        activatedAtMs: null,
        lastUsedAtMs: null,
        expiresAtMs: null,
        updatedAtMs: now,
      };
      store.codes[code] = record;
      syncLongTermKeyMonitoring(record, now, 'สร้างคีย์แบบชุด');
      created.push(record);
    }

    appendAuditLog(
      'CREATE_CODE',
      created.length === 1 ? created[0].code : `BATCH-${created.length}`,
      `สร้างคีย์ส่งลูกค้า ${created.length} ชุด (${planDays} วัน)`
    );
    saveStore();
    res.status(201).json({ codes: created });
  });

  // Admin: mark a key as sent to customer via delivery channel
  app.post('/api/admin/codes/:code/sent', requireAuth, requireAdmin, (req, res) => {
    const code = normalizeCode(req.params.code);
    const target = store.codes[code];
    if (!VALID_CODE_REGEX.test(code) || !target) {
      res.status(404).json({ error: 'ไม่พบรหัสนี้ในระบบ' });
      return;
    }
    const channel =
      typeof req.body?.channel === 'string' && req.body.channel.trim()
        ? req.body.channel.trim().slice(0, 32)
        : 'SHARE';
    const now = Date.now();
    target.sentAtMs = now;
    target.sentChannel = channel;
    target.updatedAtMs = now;
    appendAuditLog('MARK_SENT', target.code, `ส่งคีย์ ${target.code} ให้ลูกค้า (${target.customerName}) ทาง ${channel}`);
    saveStore();
    res.json({ code: target });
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
    syncLongTermKeyMonitoring(target, now, resetFromNow ? 'รีเซ็ตวันคีย์' : 'ต่ออายุคีย์');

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

  // Admin: unbind device from a key so customer can activate on a different device
  app.post('/api/admin/codes/:code/reset-device', requireAuth, requireAdmin, (req, res) => {
    const code = normalizeCode(req.params.code);
    const target = store.codes[code];
    if (!VALID_CODE_REGEX.test(code) || !target) {
      res.status(404).json({ error: 'ไม่พบรหัสนี้ในระบบ' });
      return;
    }
    target.boundDeviceId = null;
    target.boundDeviceInfo = null;
    target.boundAtMs = null;
    target.updatedAtMs = Date.now();
    appendAuditLog(
      'RESET_DEVICE',
      target.code,
      `ปลดล็อกการผูกเครื่องของรหัส ${target.code} (${target.customerName})`
    );
    saveStore();
    res.json({ code: target });
  });

  // Admin: audit & repair all keys + run auto-extend check
  app.post('/api/admin/codes/check-all', requireAuth, requireAdmin, (_req, res) => {
    const now = Date.now();
    const issues: string[] = [];
    let repairedCount = 0;

    if (!store.deviceTrialKeys || typeof store.deviceTrialKeys !== 'object') {
      store.deviceTrialKeys = {};
    }

    for (const record of Object.values(store.codes)) {
      let recordRepaired = false;
      const fallbackDays = Math.max(1, store.systemConfig.defaultDays || DEFAULT_TRIAL_DAYS);

      if (record.status !== 'ACTIVE' && record.status !== 'SUSPENDED') {
        record.status = 'ACTIVE';
        issues.push(`ซ่อมสถานะคีย์ ${record.code} -> ACTIVE`);
        recordRepaired = true;
      }

      if (!Number.isFinite(record.planDays) || record.planDays <= 0) {
        record.planDays = fallbackDays;
        issues.push(`ซ่อมจำนวนวันคีย์ ${record.code} -> ${fallbackDays} วัน`);
        recordRepaired = true;
      }

      if (record.activatedAtMs !== null && record.expiresAtMs === null) {
        record.expiresAtMs = record.activatedAtMs + record.planDays * MS_PER_DAY;
        issues.push(`ซ่อมวันหมดอายุที่ขาดหายของคีย์ ${record.code}`);
        recordRepaired = true;
      } else if (record.activatedAtMs === null && record.expiresAtMs !== null) {
        record.activatedAtMs = record.createdAtMs || now;
        issues.push(`ซ่อมเวลาเปิดใช้ของคีย์ ${record.code}`);
        recordRepaired = true;
      } else if (
        record.activatedAtMs !== null &&
        record.expiresAtMs !== null &&
        record.expiresAtMs < record.activatedAtMs
      ) {
        record.expiresAtMs = record.activatedAtMs + record.planDays * MS_PER_DAY;
        issues.push(`ซ่อมวันหมดอายุที่น้อยกว่าวันเปิดใช้ของคีย์ ${record.code}`);
        recordRepaired = true;
      }

      if (
        record.boundDeviceId &&
        record.sentChannel === 'AUTO_TRIAL' &&
        !store.deviceTrialKeys[record.boundDeviceId]
      ) {
        store.deviceTrialKeys[record.boundDeviceId] = record.code;
        issues.push(`ผูกดัชนีเครื่องสิทธิ์ทดลองให้คีย์ ${record.code}`);
        recordRepaired = true;
      }

      const monitorRes = syncLongTermKeyMonitoring(record, now, 'ตรวจเช็คคีย์ทั้งระบบ', true);
      if (monitorRes.newlyEnrolled) {
        issues.push(`จดจำคีย์ระยะยาว (>15 วัน) ${record.code} เข้าสู่ระบบตรวจสอบตลอดเวลา`);
        recordRepaired = true;
      }

      if (recordRepaired) {
        record.updatedAtMs = now;
        repairedCount += 1;
      }
    }

    const phoneList = Object.values(store.permanentPhones);
    const seenSlots = new Set<number>();
    for (const p of phoneList.sort((a, b) => a.slot - b.slot)) {
      if (!VALID_PHONE_REGEX.test(p.phone)) {
        issues.push(`พบรูปแบบเบอร์ไม่สมบูรณ์: ${p.phone}`);
      }
      if (p.status !== 'ACTIVE' && p.status !== 'SUSPENDED') {
        p.status = 'ACTIVE';
        p.updatedAtMs = now;
        repairedCount += 1;
        issues.push(`ซ่อมสถานะเบอร์ถาวร ${p.phone} -> ACTIVE`);
      }
      if (!Number.isFinite(p.slot) || p.slot < 1 || p.slot > MAX_PERMANENT_PHONE_SLOTS || seenSlots.has(p.slot)) {
        let nextSlot = 1;
        while (seenSlots.has(nextSlot) && nextSlot <= MAX_PERMANENT_PHONE_SLOTS) {
          nextSlot += 1;
        }
        p.slot = Math.min(MAX_PERMANENT_PHONE_SLOTS, nextSlot);
        p.updatedAtMs = now;
        repairedCount += 1;
        issues.push(`จัดลำดับช่องเบอร์ถาวร ${p.phone} -> ช่อง ${p.slot}`);
      }
      seenSlots.add(p.slot);
    }

    const autoExtendedCodes = runAutoExtendCheck(now);

    let waitingCount = 0;
    let activeCount = 0;
    let expiringCount = 0;
    let expiredCount = 0;
    let suspendedCount = 0;
    let boundDeviceCount = 0;
    let autoExtendEnabledCount = 0;
    let monitoredLongTermCount = 0;

    const allCodes = Object.values(store.codes).sort((a, b) => b.createdAtMs - a.createdAtMs);
    for (const c of allCodes) {
      if (c.boundDeviceId) boundDeviceCount += 1;
      if (isAutoExtendActiveForCode(c, store.systemConfig)) autoExtendEnabledCount += 1;
      if (c.monitoredLongTerm || isLongTermKey(c, now)) monitoredLongTermCount += 1;

      if (c.status === 'SUSPENDED') {
        suspendedCount += 1;
      } else if (c.activatedAtMs === null || c.expiresAtMs === null) {
        waitingCount += 1;
      } else {
        const rem = c.expiresAtMs - now;
        if (rem <= 0) {
          expiredCount += 1;
        } else {
          activeCount += 1;
          if (rem <= 2 * MS_PER_DAY) expiringCount += 1;
        }
      }
    }

    appendAuditLog(
      'AUDIT_CHECK_KEYS',
      'ALL_KEYS',
      `ตรวจเช็คทั้งหมด ${allCodes.length} คีย์ (ติดตาม >15 วัน ${monitoredLongTermCount} คีย์) / ${phoneList.length} เบอร์ถาวร · ซ่อม ${repairedCount} รายการ · เพิ่มวันอัตโนมัติ ${autoExtendedCodes.length} คีย์`
    );
    saveStore();

    res.json({
      checkedAtMs: now,
      totalCodes: allCodes.length,
      totalPhones: phoneList.length,
      waitingCount,
      activeCount,
      expiringCount,
      expiredCount,
      suspendedCount,
      boundDeviceCount,
      autoExtendEnabledCount,
      monitoredLongTermCount,
      repairedCount,
      autoExtendedCount: autoExtendedCodes.length,
      autoExtendedCodes,
      issues: issues.slice(0, 30),
      codes: allCodes,
    });
  });

  // Admin: bulk extend days across matching keys
  app.post('/api/admin/codes/bulk-extend', requireAuth, requireAdmin, (req, res) => {
    const scope = req.body?.scope;
    if (
      scope !== 'EXPIRED' &&
      scope !== 'EXPIRING' &&
      scope !== 'EXPIRED_AND_EXPIRING' &&
      scope !== 'ALL_ACTIVE'
    ) {
      res.status(400).json({ error: 'ขอบเขตการเพิ่มวันไม่ถูกต้อง' });
      return;
    }

    const rawDays = Number(req.body?.days);
    const days = Number.isFinite(rawDays)
      ? Math.max(1, Math.min(3650, Math.round(rawDays)))
      : Math.max(1, store.systemConfig.defaultDays || DEFAULT_TRIAL_DAYS);
    const now = Date.now();
    const extendedCodes: string[] = [];

    for (const target of Object.values(store.codes)) {
      if (target.status === 'SUSPENDED') continue;
      const isWaiting = target.activatedAtMs === null || target.expiresAtMs === null;
      const remMs = isWaiting ? Number.MAX_SAFE_INTEGER : (target.expiresAtMs ?? 0) - now;

      let matches = false;
      if (scope === 'ALL_ACTIVE') {
        matches = true;
      } else if (scope === 'EXPIRED') {
        matches = !isWaiting && remMs <= 0;
      } else if (scope === 'EXPIRING') {
        matches = !isWaiting && remMs > 0 && remMs <= 2 * MS_PER_DAY;
      } else if (scope === 'EXPIRED_AND_EXPIRING') {
        matches = !isWaiting && remMs <= 2 * MS_PER_DAY;
      }

      if (!matches) continue;

      if (isWaiting) {
        target.planDays = Math.min(3650, (target.planDays || 0) + days);
      } else {
        const baseMs = Math.max(now, target.expiresAtMs!);
        target.expiresAtMs = baseMs + days * MS_PER_DAY;
        target.planDays = Math.min(3650, (target.planDays || 0) + days);
      }
      target.updatedAtMs = now;
      syncLongTermKeyMonitoring(target, now, 'เพิ่มวันแบบกลุ่ม');
      extendedCodes.push(target.code);
    }

    if (extendedCodes.length > 0) {
      appendAuditLog(
        'EXTEND_DAYS',
        `BULK:${scope}`,
        `เพิ่มวันแบบกลุ่ม +${days} วัน ให้ ${extendedCodes.length} คีย์ (${scope})`
      );
      saveStore();
    }

    const codes = Object.values(store.codes).sort((a, b) => b.createdAtMs - a.createdAtMs);
    res.json({
      extendedCount: extendedCodes.length,
      extendedCodes,
      days,
      codes,
    });
  });

  // Admin: toggle per-key automatic day extension
  app.post('/api/admin/codes/:code/auto-extend', requireAuth, requireAdmin, (req, res) => {
    const code = normalizeCode(req.params.code);
    const target = store.codes[code];
    if (!VALID_CODE_REGEX.test(code) || !target) {
      res.status(404).json({ error: 'ไม่พบรหัสนี้ในระบบ' });
      return;
    }

    if (typeof req.body?.enabled !== 'boolean') {
      res.status(400).json({ error: 'กรุณาระบุสถานะเปิด/ปิดเพิ่มวันอัตโนมัติ (enabled)' });
      return;
    }

    const enabled = req.body.enabled;
    const now = Date.now();
    target.autoExtend = enabled;
    target.updatedAtMs = now;
    appendAuditLog(
      'AUTO_EXTEND',
      target.code,
      enabled
        ? `เปิดระบบเพิ่มวันอัตโนมัติให้คีย์ ${target.code} (${target.customerName})`
        : `ปิดระบบเพิ่มวันอัตโนมัติให้คีย์ ${target.code} (${target.customerName})`
    );
    saveStore();

    const extendedNow = enabled ? runAutoExtendCheck(now) : [];
    res.json({
      code: store.codes[code],
      autoExtendedNow: extendedNow.includes(code),
    });
  });

  // Admin: batch update customer name, note, status, or auto-extend across code slots
  app.post('/api/admin/codes/batch-update', requireAuth, requireAdmin, (req, res) => {
    const rawEntries = Array.isArray(req.body?.entries) ? req.body.entries : null;
    if (!rawEntries) {
      res.status(400).json({ error: 'รูปแบบข้อมูลช่องคีย์ไม่ถูกต้อง' });
      return;
    }

    const now = Date.now();
    let updatedCount = 0;
    for (const item of rawEntries.slice(0, 500)) {
      const entry = item as {
        code?: unknown;
        customerName?: unknown;
        note?: unknown;
        status?: unknown;
        autoExtend?: unknown;
      };
      const code = normalizeCode(entry?.code);
      const target = VALID_CODE_REGEX.test(code) ? store.codes[code] : undefined;
      if (!target) continue;

      let changed = false;
      if (typeof entry?.customerName === 'string') {
        const cleanName = entry.customerName.trim().slice(0, 80);
        if (cleanName && cleanName !== target.customerName) {
          target.customerName = cleanName;
          changed = true;
        }
      }
      if (typeof entry?.note === 'string') {
        const cleanNote = entry.note.trim().slice(0, 300);
        if (cleanNote !== target.note) {
          target.note = cleanNote;
          changed = true;
        }
      }
      if (
        (entry?.status === 'ACTIVE' || entry?.status === 'SUSPENDED') &&
        entry.status !== target.status
      ) {
        target.status = entry.status;
        changed = true;
      }
      if (typeof entry?.autoExtend === 'boolean' && entry.autoExtend !== target.autoExtend) {
        target.autoExtend = entry.autoExtend;
        changed = true;
      }

      if (changed) {
        target.updatedAtMs = now;
        updatedCount += 1;
      }
    }

    if (updatedCount > 0) {
      appendAuditLog(
        'UPDATE_NOTE',
        'BATCH_SLOTS',
        `บันทึกข้อมูลช่องคีย์ที่เคยเข้าใช้งานทั้งหมด ${updatedCount} ช่อง`
      );
      saveStore();
    }

    runAutoExtendCheck(now);
    const codes = Object.values(store.codes).sort((a, b) => b.createdAtMs - a.createdAtMs);
    res.json({ updatedCount, codes });
  });

  // Admin: update default days, auto-extend policy, contact info for getting codes, and announcement
  app.post('/api/admin/policy', requireAuth, requireAdmin, (req, res) => {
    const rawDays = Number(req.body?.defaultDays);
    const defaultDays = Number.isFinite(rawDays)
      ? Math.max(1, Math.min(365, Math.round(rawDays)))
      : DEFAULT_TRIAL_DAYS;
    const autoExtendEnabled =
      typeof req.body?.autoExtendEnabled === 'boolean'
        ? req.body.autoExtendEnabled
        : Boolean(store.systemConfig.autoExtendEnabled);
    const rawAutoDays = Number(req.body?.autoExtendDays);
    const autoExtendDays = Number.isFinite(rawAutoDays)
      ? Math.max(1, Math.min(365, Math.round(rawAutoDays)))
      : store.systemConfig.autoExtendDays || defaultDays;
    const rawTriggerHours = Number(req.body?.autoExtendTriggerHours);
    const autoExtendTriggerHours = Number.isFinite(rawTriggerHours)
      ? Math.max(0, Math.min(168, Math.round(rawTriggerHours)))
      : store.systemConfig.autoExtendTriggerHours ?? 24;
    const contactText =
      typeof req.body?.contactText === 'string' && req.body.contactText.trim()
        ? req.body.contactText.trim().slice(0, 250)
        : ADMIN_CONTACT_DEFAULT;
    const announcement =
      typeof req.body?.announcement === 'string' ? req.body.announcement.trim().slice(0, 300) : '';
    const lineGroupUrl = sanitizeHttpUrl(
      req.body?.lineGroupUrl,
      store.systemConfig.lineGroupUrl || DEFAULT_LINE_GROUP_URL
    );
    const apkDownloadUrl =
      typeof req.body?.apkDownloadUrl === 'string'
        ? sanitizeOptionalApkUrl(req.body.apkDownloadUrl)
        : sanitizeOptionalApkUrl(store.systemConfig.apkDownloadUrl);
    const iosInstallUrl =
      typeof req.body?.iosInstallUrl === 'string'
        ? sanitizeOptionalHttpUrl(req.body.iosInstallUrl)
        : sanitizeOptionalHttpUrl(store.systemConfig.iosInstallUrl);
    const maintenanceClosed =
      typeof req.body?.maintenanceClosed === 'boolean'
        ? req.body.maintenanceClosed
        : Boolean(store.systemConfig.maintenanceClosed);
    const maintenanceBannerTitle =
      typeof req.body?.maintenanceBannerTitle === 'string' &&
      req.body.maintenanceBannerTitle.trim()
        ? req.body.maintenanceBannerTitle.trim().slice(0, 120)
        : store.systemConfig.maintenanceBannerTitle || DEFAULT_MAINTENANCE_TITLE;
    const maintenanceBannerMessage =
      typeof req.body?.maintenanceBannerMessage === 'string' &&
      req.body.maintenanceBannerMessage.trim()
        ? req.body.maintenanceBannerMessage.trim().slice(0, 300)
        : store.systemConfig.maintenanceBannerMessage || DEFAULT_MAINTENANCE_MESSAGE;

    store.systemConfig = {
      ...store.systemConfig,
      defaultDays,
      autoExtendEnabled,
      autoExtendDays,
      autoExtendTriggerHours,
      contactText,
      lineGroupUrl,
      apkDownloadUrl,
      iosInstallUrl,
      announcement,
      maintenanceClosed,
      maintenanceBannerTitle,
      maintenanceBannerMessage,
      updatedAtMs: Date.now(),
    };
    appendAuditLog(
      'UPDATE_POLICY',
      'SYSTEM',
      `อัปเดตวันเริ่มต้น ${defaultDays} วัน · โหมดปิดระบบ: ${maintenanceClosed ? 'เปิด (เฉพาะ RIDER REMAP + แอดมิน)' : 'ปิด (เปิดให้ทุกคน)'} · เพิ่มวันอัตโนมัติ: ${autoExtendEnabled ? `เปิด (+${autoExtendDays} วัน ก่อนหมด ${autoExtendTriggerHours} ชม.)` : 'ปิด'}`
    );
    saveStore();

    const autoExtendedCodes = autoExtendEnabled ? runAutoExtendCheck() : [];
    res.json({
      systemConfig: store.systemConfig,
      autoExtendedCount: autoExtendedCodes.length,
    });
  });

  // Admin: broadcast an instant update & announcement to all customer devices
  app.post('/api/admin/push-update', requireAuth, requireAdmin, (req, res) => {
    const now = Date.now();
    const customVersion =
      typeof req.body?.appVersion === 'string' && req.body.appVersion.trim()
        ? req.body.appVersion.trim().slice(0, 40)
        : `v${new Date(now).toISOString().slice(0, 16).replace(/[-:T]/g, '.')}`;
    const announcement =
      typeof req.body?.announcement === 'string' && req.body.announcement.trim()
        ? req.body.announcement.trim().slice(0, 300)
        : store.systemConfig.announcement || DEFAULT_RELEASE_ANNOUNCEMENT;

    const autoExtendedCodes = runAutoExtendCheck(now);
    store.systemConfig = {
      ...store.systemConfig,
      appVersion: customVersion,
      announcement,
      updatedAtMs: now,
      releaseUpdatedAtMs: now,
    };
    appendAuditLog(
      'PUSH_UPDATE',
      customVersion,
      `อัปเดตทั้งหมดเวอร์ชัน ${customVersion} ให้ลูกค้าทุกคน (ต่อวันอัตโนมัติ ${autoExtendedCodes.length} คีย์): ${announcement}`
    );
    saveStore();
    res.json({
      systemConfig: store.systemConfig,
      autoExtendedCount: autoExtendedCodes.length,
    });
  });

  // Issue Reporting Table: list own issues (or all issues for Admin)
  app.get('/api/issues', requireAuth, (req: AuthedRequest, res) => {
    const session = req.session;
    if (!session) {
      res.status(401).json({ error: 'กรุณาเข้าสู่ระบบก่อน' });
      return;
    }
    const allIssues = [...store.issueReports].sort((a, b) => b.createdAtMs - a.createdAtMs);
    const issueReports =
      session.role === 'ADMIN'
        ? allIssues
        : allIssues.filter((item) => item.reporterCode === session.code);
    res.json({ issueReports });
  });

  // Issue Reporting Table: create a new issue report with current vehicle/ECU/protocol context
  app.post('/api/issues', requireAuth, (req: AuthedRequest, res) => {
    const session = req.session;
    if (!session) {
      res.status(401).json({ error: 'กรุณาเข้าสู่ระบบก่อน' });
      return;
    }
    const sessionView = buildSessionView(session);
    if (!sessionView) {
      res.status(401).json({ error: 'เซสชันไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่' });
      return;
    }

    const message =
      typeof req.body?.message === 'string' ? req.body.message.trim().slice(0, 600) : '';
    if (message.length < 3) {
      res.status(400).json({ error: 'กรุณากรอกรายละเอียดปัญหาอย่างน้อย 3 ตัวอักษร' });
      return;
    }

    const category =
      typeof req.body?.category === 'string' && req.body.category.trim()
        ? req.body.category.trim().slice(0, 60)
        : 'ทั่วไป';
    const vehicleModel =
      typeof req.body?.vehicleModel === 'string' && req.body.vehicleModel.trim()
        ? req.body.vehicleModel.trim().slice(0, 100)
        : '-';
    const ecuCode =
      typeof req.body?.ecuCode === 'string' && req.body.ecuCode.trim()
        ? req.body.ecuCode.trim().slice(0, 40)
        : '-';
    const headerMode =
      typeof req.body?.headerMode === 'string' && req.body.headerMode.trim()
        ? req.body.headerMode.trim().slice(0, 32)
        : 'AUTO';
    const ecmId =
      typeof req.body?.ecmId === 'string' ? req.body.ecmId.trim().slice(0, 40) : '';
    const otgConnected = Boolean(req.body?.otgConnected);
    const rawSeverity =
      typeof req.body?.severity === 'string' ? req.body.severity.toUpperCase() : 'MEDIUM';
    const severity: IssueSeverity =
      rawSeverity === 'HIGH' || rawSeverity === 'LOW' ? rawSeverity : 'MEDIUM';

    const now = Date.now();
    const issueReport: IssueReportRecord = {
      id: `iss_${crypto.randomBytes(6).toString('hex')}`,
      reporterCode: sessionView.code,
      reporterName: sessionView.customerName || sessionView.code,
      vehicleModel,
      ecuCode,
      headerMode,
      ecmId,
      otgConnected,
      category,
      severity,
      message,
      status: 'OPEN',
      adminReply: '',
      createdAtMs: now,
      updatedAtMs: now,
      resolvedAtMs: null,
    };

    store.issueReports = [issueReport, ...store.issueReports].slice(0, 200);
    saveStore();
    res.status(201).json({ issueReport });
  });

  // Admin: reply or update status of a customer issue report
  app.post('/api/admin/issues/:id', requireAuth, requireAdmin, (req, res) => {
    const id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    const idx = store.issueReports.findIndex((item) => item.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'ไม่พบรายการแจ้งปัญหานี้' });
      return;
    }

    const current = store.issueReports[idx];
    const now = Date.now();
    const nextStatus: IssueStatus =
      req.body?.status === 'RESOLVED' || req.body?.status === 'OPEN'
        ? req.body.status
        : current.status;
    const nextReply =
      typeof req.body?.adminReply === 'string'
        ? req.body.adminReply.trim().slice(0, 400)
        : current.adminReply;

    const updated: IssueReportRecord = {
      ...current,
      status: nextStatus,
      adminReply: nextReply,
      updatedAtMs: now,
      resolvedAtMs: nextStatus === 'RESOLVED' ? (current.resolvedAtMs ?? now) : null,
    };
    store.issueReports[idx] = updated;
    appendAuditLog(
      'UPDATE_ISSUE',
      updated.reporterCode,
      `อัปเดตแจ้งปัญหา (${updated.category}): ${updated.status}${updated.adminReply ? ` · ${updated.adminReply}` : ''}`
    );
    saveStore();
    res.json({ issueReport: updated });
  });

  // Admin: delete an issue report row
  app.delete('/api/admin/issues/:id', requireAuth, requireAdmin, (req, res) => {
    const id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    const target = store.issueReports.find((item) => item.id === id);
    if (!target) {
      res.status(404).json({ error: 'ไม่พบรายการแจ้งปัญหานี้' });
      return;
    }
    store.issueReports = store.issueReports.filter((item) => item.id !== id);
    appendAuditLog(
      'DELETE_ISSUE',
      target.reporterCode,
      `ลบรายการแจ้งปัญหา: ${target.category} (${target.ecuCode})`
    );
    saveStore();
    res.json({ ok: true });
  });

  // Flash Telemetry Logs: record every flash attempt (success or failure) with TX/RX trace per user/phone
  app.get('/api/flash-logs', requireAuth, (req: AuthedRequest, res) => {
    const session = req.session;
    if (!session) {
      res.status(401).json({ error: 'กรุณาเข้าสู่ระบบก่อน' });
      return;
    }
    const queryFilter =
      typeof req.query?.phone === 'string'
        ? req.query.phone.trim().toLowerCase()
        : typeof req.query?.code === 'string'
        ? req.query.code.trim().toLowerCase()
        : '';
    const allLogs = [...(store.flashLogs ?? [])].sort((a, b) => b.createdAtMs - a.createdAtMs);
    let flashLogs =
      session.role === 'ADMIN'
        ? allLogs
        : allLogs.filter((item) => item.reporterCode === session.code);
    if (queryFilter) {
      flashLogs = flashLogs.filter(
        (item) =>
          item.reporterCode.toLowerCase().includes(queryFilter) ||
          item.reporterName.toLowerCase().includes(queryFilter) ||
          item.ecuCode.toLowerCase().includes(queryFilter) ||
          item.ecmId.toLowerCase().includes(queryFilter)
      );
    }
    res.json({ flashLogs });
  });

  app.post('/api/flash-logs', requireAuth, (req: AuthedRequest, res) => {
    const session = req.session;
    if (!session) {
      res.status(401).json({ error: 'กรุณาเข้าสู่ระบบก่อน' });
      return;
    }
    const sessionView = buildSessionView(session);
    if (!sessionView) {
      res.status(401).json({ error: 'เซสชันไม่ถูกต้อง' });
      return;
    }
    const rawLogs: unknown[] = Array.isArray(req.body?.logs) ? req.body.logs : [];
    const logs = rawLogs
      .filter((l): l is string => typeof l === 'string')
      .map((l) => l.trim().slice(0, 300))
      .slice(0, 60);
    const now = Date.now();
    const record: FlashSessionLogRecord = {
      id: `fl_${crypto.randomBytes(6).toString('hex')}`,
      reporterCode: sessionView.code,
      reporterName: sessionView.customerName || sessionView.code,
      vehicleModel:
        typeof req.body?.vehicleModel === 'string' && req.body.vehicleModel.trim()
          ? req.body.vehicleModel.trim().slice(0, 100)
          : '-',
      ecuCode:
        typeof req.body?.ecuCode === 'string' && req.body.ecuCode.trim()
          ? req.body.ecuCode.trim().slice(0, 40)
          : '-',
      ecmId: typeof req.body?.ecmId === 'string' ? req.body.ecmId.trim().slice(0, 40) : '',
      headerMode:
        typeof req.body?.headerMode === 'string' && req.body.headerMode.trim()
          ? req.body.headerMode.trim().slice(0, 32)
          : 'auto',
      activeHeader:
        typeof req.body?.activeHeader === 'string' && req.body.activeHeader.trim()
          ? req.body.activeHeader.trim().slice(0, 32)
          : '0x72',
      recoveryMode: Boolean(req.body?.recoveryMode),
      fileName:
        typeof req.body?.fileName === 'string' ? req.body.fileName.trim().slice(0, 120) : '',
      fileSizeKb: Math.max(0, Math.round(Number(req.body?.fileSizeKb) || 0)),
      checksumOffsetHex:
        typeof req.body?.checksumOffsetHex === 'string'
          ? req.body.checksumOffsetHex.trim().slice(0, 24)
          : 'auto',
      success: Boolean(req.body?.success),
      errorMessage:
        typeof req.body?.errorMessage === 'string'
          ? req.body.errorMessage.trim().slice(0, 300)
          : '',
      durationMs: Math.max(0, Math.round(Number(req.body?.durationMs) || 0)),
      logs,
      createdAtMs: now,
    };
    store.flashLogs = [record, ...(store.flashLogs ?? [])].slice(0, 300);
    saveStore();
    res.status(201).json({ flashLog: record });
  });

  app.delete('/api/admin/flash-logs/:id', requireAuth, requireAdmin, (req, res) => {
    const id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    const existing = store.flashLogs ?? [];
    if (!existing.some((item) => item.id === id)) {
      res.status(404).json({ error: 'ไม่พบรายการ Log อัดกล่องนี้' });
      return;
    }
    store.flashLogs = existing.filter((item) => item.id !== id);
    saveStore();
    res.json({ ok: true });
  });

  function resolveSafeVaultContentPath(id: string, kind: VaultFileKind): string {
    if (!VALID_VAULT_FILE_ID_REGEX.test(id)) {
      throw new Error('Invalid vault file identifier');
    }
    const ext = kind === 'XDF' ? 'xdf' : 'bin';
    const targetPath = path.resolve(VAULT_DIR, `${id}.${ext}`);
    if (!targetPath.startsWith(VAULT_DIR + path.sep)) {
      throw new Error('Invalid vault storage path');
    }
    return targetPath;
  }

  function sanitizeVaultFileName(raw: unknown, kind: VaultFileKind): string {
    if (typeof raw !== 'string') return '';
    const base = path.basename(raw.trim()).replace(/[\x00-\x1f<>:"/\\|?*]+/g, '_');
    const clean = base.slice(0, 120).trim();
    if (!clean) return '';
    const lower = clean.toLowerCase();
    if (kind === 'BIN') {
      return lower.endsWith('.bin') || lower.endsWith('.rom') ? clean : `${clean}.bin`;
    }
    return lower.endsWith('.xdf') || lower.endsWith('.xml') ? clean : `${clean}.xdf`;
  }

  // Shared Vehicle File Vault: list all Admin-uploaded vehicle files (all authenticated users)
  app.get('/api/vault/files', requireAuth, (_req, res) => {
    const files = [...store.vaultFiles].sort((a, b) => b.uploadedAtMs - a.uploadedAtMs);
    res.json({ files });
  });

  // Shared Vehicle File Vault: fetch actual binary/XML content of a shared file
  app.get('/api/vault/files/:id/content', requireAuth, (req, res) => {
    const id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    if (!VALID_VAULT_FILE_ID_REGEX.test(id)) {
      res.status(400).json({ error: 'รหัสไฟล์คลังไม่ถูกต้อง' });
      return;
    }
    const record = store.vaultFiles.find((item) => item.id === id);
    if (!record) {
      res.status(404).json({ error: 'ไม่พบไฟล์รถรายการนี้ในคลัง' });
      return;
    }
    try {
      const filePath = resolveSafeVaultContentPath(record.id, record.kind);
      if (!fs.existsSync(filePath)) {
        res.status(404).json({ error: 'ไม่พบข้อมูลไฟล์ต้นฉบับในเซิร์ฟเวอร์' });
        return;
      }
      if (record.kind === 'XDF') {
        const xmlContent = fs.readFileSync(filePath, 'utf8');
        res.json({ file: record, xmlContent });
        return;
      }
      const bytes = fs.readFileSync(filePath);
      res.json({ file: record, contentBase64: bytes.toString('base64') });
    } catch (err) {
      console.error('Vault read failed:', err);
      res.status(500).json({ error: 'ไม่สามารถอ่านไฟล์จากคลังได้' });
    }
  });

  // Admin-only: upload a vehicle BIN or XDF file into the shared central vault
  app.post(
    '/api/admin/vault/files',
    express.json({ limit: '4mb' }),
    requireAuth,
    requireAdmin,
    (req, res) => {
      const kindRaw = typeof req.body?.kind === 'string' ? req.body.kind.toUpperCase() : '';
      if (kindRaw !== 'BIN' && kindRaw !== 'XDF') {
        res.status(400).json({ error: 'กรุณาระบุชนิดไฟล์เป็น BIN หรือ XDF เท่านั้น' });
        return;
      }
      const kind: VaultFileKind = kindRaw;
      const fileName = sanitizeVaultFileName(req.body?.fileName, kind);
      if (!fileName) {
        res.status(400).json({ error: 'กรุณาระบุชื่อไฟล์ที่ถูกต้อง' });
        return;
      }
      const ecuCode =
        typeof req.body?.ecuCode === 'string' && req.body.ecuCode.trim()
          ? req.body.ecuCode.trim().slice(0, 40)
          : 'CUSTOM';
      const modelLabel =
        typeof req.body?.modelLabel === 'string' && req.body.modelLabel.trim()
          ? req.body.modelLabel.trim().slice(0, 100)
          : ecuCode;
      const stageLabel =
        typeof req.body?.stageLabel === 'string' && req.body.stageLabel.trim()
          ? req.body.stageLabel.trim().slice(0, 80)
          : kind === 'XDF'
          ? 'ไฟล์ XDF จากแอดมิน'
          : 'ไฟล์รถจากแอดมิน';
      const fuelSpec =
        typeof req.body?.fuelSpec === 'string' && req.body.fuelSpec.trim()
          ? req.body.fuelSpec.trim().slice(0, 40)
          : 'Gasohol 95 / E20';
      const rawRev = Number(req.body?.revLimitRpm);
      const revLimitRpm =
        Number.isFinite(rawRev) && rawRev >= 5000 && rawRev <= 18000 ? Math.round(rawRev) : null;
      const notes =
        typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 300) : '';
      const checksumHex =
        typeof req.body?.checksumHex === 'string' && req.body.checksumHex.trim()
          ? req.body.checksumHex.trim().slice(0, 24)
          : '0xAUTO';
      const rawTables = Number(req.body?.tableCount);
      const rawScalars = Number(req.body?.scalarCount);
      const tableCount = Number.isFinite(rawTables) ? Math.max(0, Math.min(2000, Math.round(rawTables))) : 0;
      const scalarCount = Number.isFinite(rawScalars) ? Math.max(0, Math.min(2000, Math.round(rawScalars))) : 0;

      const id = `vf_${crypto.randomBytes(8).toString('hex')}`;
      let sizeBytes = 0;
      let targetPath = '';

      try {
        fs.mkdirSync(VAULT_DIR, { recursive: true });
        targetPath = resolveSafeVaultContentPath(id, kind);

        if (kind === 'BIN') {
          const b64 = typeof req.body?.contentBase64 === 'string' ? req.body.contentBase64.trim() : '';
          if (!b64 || !/^[A-Za-z0-9+/=]+$/.test(b64)) {
            res.status(400).json({ error: 'ข้อมูลไฟล์ .BIN ไม่ถูกต้อง' });
            return;
          }
          const buf = Buffer.from(b64, 'base64');
          if (buf.length < 1024 || buf.length > MAX_VAULT_BIN_BYTES) {
            res.status(400).json({ error: 'ขนาดไฟล์ .BIN ต้องอยู่ระหว่าง 1 KB – 2,048 KB' });
            return;
          }
          sizeBytes = buf.length;
          fs.writeFileSync(targetPath, buf, { mode: 0o600 });
        } else {
          const xmlContent = typeof req.body?.xmlContent === 'string' ? req.body.xmlContent : '';
          if (!xmlContent || xmlContent.length > MAX_VAULT_XDF_BYTES) {
            res.status(400).json({ error: 'ขนาดไฟล์ .XDF ไม่ถูกต้อง (สูงสุด 2 MB)' });
            return;
          }
          const upper = xmlContent.toUpperCase();
          if (!upper.includes('<XDFFORMAT') && !upper.includes('<XDFTABLE') && !upper.includes('<XDFCONSTANT')) {
            res.status(400).json({ error: 'ไฟล์ที่เลือกไม่ใช่โครงสร้างไฟล์ .XDF ที่ถูกต้อง' });
            return;
          }
          const buf = Buffer.from(xmlContent, 'utf8');
          sizeBytes = buf.length;
          fs.writeFileSync(targetPath, buf, { mode: 0o600 });
        }
      } catch (err) {
        console.error('Vault save failed:', err);
        res.status(500).json({ error: 'ไม่สามารถบันทึกไฟล์ลงคลังเซิร์ฟเวอร์ได้' });
        return;
      }

      const now = Date.now();
      const record: SharedVaultFileRecord = {
        id,
        kind,
        fileName,
        ecuCode,
        modelLabel,
        stageLabel,
        fuelSpec,
        revLimitRpm,
        sizeBytes,
        sizeKb: Math.max(1, Math.round(sizeBytes / 1024)),
        checksumHex,
        tableCount,
        scalarCount,
        notes,
        uploadedAtMs: now,
        uploadedBy: 'ADMIN',
      };

      store.vaultFiles = [record, ...store.vaultFiles].slice(0, 300);
      appendAuditLog(
        'UPLOAD_VAULT_FILE',
        ecuCode,
        `แอดมินอัปโหลดไฟล์ ${kind}: ${fileName} (${record.sizeKb} KB)`
      );
      saveStore();
      res.status(201).json({ file: record });
    }
  );

  // Admin-only: remove a shared vehicle file from vault
  app.delete('/api/admin/vault/files/:id', requireAuth, requireAdmin, (req, res) => {
    const id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    if (!VALID_VAULT_FILE_ID_REGEX.test(id)) {
      res.status(400).json({ error: 'รหัสไฟล์คลังไม่ถูกต้อง' });
      return;
    }
    const target = store.vaultFiles.find((item) => item.id === id);
    if (!target) {
      res.status(404).json({ error: 'ไม่พบไฟล์รายการนี้ในคลัง' });
      return;
    }
    try {
      const targetPath = resolveSafeVaultContentPath(target.id, target.kind);
      if (fs.existsSync(targetPath)) {
        fs.unlinkSync(targetPath);
      }
    } catch {
      // Continue deleting metadata even if disk file already absent
    }
    store.vaultFiles = store.vaultFiles.filter((item) => item.id !== id);
    appendAuditLog(
      'DELETE_VAULT_FILE',
      target.ecuCode,
      `ลบไฟล์คลัง ${target.kind}: ${target.fileName}`
    );
    saveStore();
    res.json({ ok: true });
  });

  // =========================================================================
  // Cross-Device Live ECU Telemetry & AFR Table Sync Rooms (/api/sync-room/* + /ws/ecu-sync)
  // =========================================================================
  const VALID_SYNC_ROOM_REGEX = /^[A-Z0-9]{4,10}$/;
  const SYNC_ROOM_TTL_MS = 2 * 60 * 60 * 1000;
  const MAX_SYNC_ROOMS = 500;
  const MAX_SYNC_HISTORY = 400;
  const WS_TICKET_TTL_MS = 2 * 60 * 1000;

  interface SyncWsTicketPayload {
    kind: 'SYNC_WS';
    roomCode: string;
    syncRole: 'host' | 'viewer';
    sessionRole: 'ADMIN' | 'USER';
    sessionCode: string;
    iat: number;
    exp: number;
  }

  interface SyncRoomState {
    roomCode: string;
    ownerCode: string;
    latestPayload: Record<string, unknown> | null;
    historyBuffer: Array<Record<string, unknown>>;
    hosts: Set<WebSocket>;
    viewers: Set<WebSocket>;
    createdAtMs: number;
    lastActivityAtMs: number;
  }

  interface TrackedSyncSocket {
    roomCode: string;
    syncRole: 'host' | 'viewer';
    sessionRole: 'ADMIN' | 'USER';
    sessionCode: string;
    isAlive: boolean;
  }

  const syncRooms = new Map<string, SyncRoomState>();
  const socketMeta = new WeakMap<WebSocket, TrackedSyncSocket>();

  function normalizeRoomCodeInput(raw: unknown): string {
    if (typeof raw !== 'string') return '';
    return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  function generateSyncRoomCode(): string {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (let attempt = 0; attempt < 20; attempt++) {
      const bytes = crypto.randomBytes(6);
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += alphabet[bytes[i] % alphabet.length];
      }
      if (!syncRooms.has(code)) return code;
    }
    return `R${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  }

  function pruneIdleSyncRooms(now = Date.now()): void {
    for (const [code, room] of syncRooms.entries()) {
      if (
        room.hosts.size === 0 &&
        room.viewers.size === 0 &&
        now - room.lastActivityAtMs > SYNC_ROOM_TTL_MS
      ) {
        syncRooms.delete(code);
      }
    }
    if (syncRooms.size >= MAX_SYNC_ROOMS) {
      const sorted = Array.from(syncRooms.entries()).sort(
        (a, b) => a[1].lastActivityAtMs - b[1].lastActivityAtMs
      );
      const excess = syncRooms.size - MAX_SYNC_ROOMS + 1;
      for (let i = 0; i < excess && i < sorted.length; i++) {
        const [oldCode, oldRoom] = sorted[i];
        if (oldRoom.hosts.size === 0 && oldRoom.viewers.size === 0) {
          syncRooms.delete(oldCode);
        }
      }
    }
  }

  function signSyncWsTicket(payload: Omit<SyncWsTicketPayload, 'kind' | 'iat' | 'exp'>): string {
    const now = Date.now();
    const full: SyncWsTicketPayload = {
      kind: 'SYNC_WS',
      ...payload,
      iat: now,
      exp: now + WS_TICKET_TTL_MS,
    };
    const b64 = Buffer.from(JSON.stringify(full), 'utf8').toString('base64url');
    const sig = crypto
      .createHmac('sha256', getSessionSecret())
      .update(`ws:${b64}`)
      .digest('base64url');
    return `${b64}.${sig}`;
  }

  function verifySyncWsTicket(ticket: string): SyncWsTicketPayload | null {
    const dotIdx = ticket.indexOf('.');
    if (dotIdx <= 0) return null;
    const b64 = ticket.slice(0, dotIdx);
    const sig = ticket.slice(dotIdx + 1);
    if (!b64 || !sig) return null;
    const expectedSig = crypto
      .createHmac('sha256', getSessionSecret())
      .update(`ws:${b64}`)
      .digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    try {
      const parsed = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8')) as SyncWsTicketPayload;
      if (
        !parsed ||
        parsed.kind !== 'SYNC_WS' ||
        (parsed.syncRole !== 'host' && parsed.syncRole !== 'viewer') ||
        (parsed.sessionRole !== 'ADMIN' && parsed.sessionRole !== 'USER') ||
        !VALID_SYNC_ROOM_REGEX.test(parsed.roomCode) ||
        typeof parsed.exp !== 'number' ||
        Date.now() > parsed.exp
      ) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  function sendJsonWs(ws: WebSocket, obj: unknown): void {
    if (ws.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(JSON.stringify(obj));
    } catch {
      // ignore transient socket send errors
    }
  }

  function broadcastRoomPresence(room: SyncRoomState): void {
    const msg = {
      type: 'ROOM_PRESENCE',
      roomCode: room.roomCode,
      hostCount: room.hosts.size,
      viewerCount: room.viewers.size,
    };
    for (const ws of room.hosts) sendJsonWs(ws, msg);
    for (const ws of room.viewers) sendJsonWs(ws, msg);
  }

  function isValidTelemetrySampleObj(raw: unknown): raw is Record<string, unknown> {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
    const obj = raw as Record<string, unknown>;
    return (
      typeof obj.rpm === 'number' &&
      Number.isFinite(obj.rpm) &&
      typeof obj.tpsPct === 'number' &&
      Number.isFinite(obj.tpsPct)
    );
  }

  function isValidFuelTrimMatrix(raw: unknown): raw is number[][] {
    if (!Array.isArray(raw) || raw.length === 0 || raw.length > 32) return false;
    return raw.every(
      (row) =>
        Array.isArray(row) &&
        row.length > 0 &&
        row.length <= 32 &&
        row.every((v) => typeof v === 'number' && Number.isFinite(v) && v >= -100 && v <= 200)
    );
  }

  app.post('/api/sync-room/join', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    pruneIdleSyncRooms();
    const syncRole = req.body?.role === 'host' ? 'host' : req.body?.role === 'viewer' ? 'viewer' : null;
    if (!syncRole) {
      res.status(400).json({ error: 'กรุณาระบุบทบาทห้องซิงก์ (host หรือ viewer)' });
      return;
    }

    const requestedCode = normalizeRoomCodeInput(req.body?.roomCode);
    const session = req.session!;
    const now = Date.now();
    let roomCode = requestedCode;

    if (syncRole === 'host') {
      if (roomCode) {
        if (!VALID_SYNC_ROOM_REGEX.test(roomCode)) {
          res.status(400).json({ error: 'รหัสห้องต้องเป็นตัวอักษรภาษาอังกฤษหรือตัวเลข 4-10 หลัก' });
          return;
        }
        const existing = syncRooms.get(roomCode);
        if (existing && existing.ownerCode !== session.code && existing.hosts.size > 0) {
          roomCode = generateSyncRoomCode();
        }
      } else {
        roomCode = generateSyncRoomCode();
      }

      if (!syncRooms.has(roomCode)) {
        syncRooms.set(roomCode, {
          roomCode,
          ownerCode: session.code,
          latestPayload: null,
          historyBuffer: [],
          hosts: new Set(),
          viewers: new Set(),
          createdAtMs: now,
          lastActivityAtMs: now,
        });
      } else {
        const room = syncRooms.get(roomCode)!;
        room.ownerCode = session.code;
        room.lastActivityAtMs = now;
      }
    } else {
      if (!roomCode || !VALID_SYNC_ROOM_REGEX.test(roomCode)) {
        res.status(400).json({ error: 'กรุณากรอกรหัสห้องซิงก์ให้ถูกต้อง (เช่น K7M9P2)' });
        return;
      }
      const existing = syncRooms.get(roomCode);
      if (!existing) {
        res.status(404).json({ error: 'ไม่พบรหัสห้องซิงก์นี้ หรือเครื่องหลักยังไม่เปิดแชร์' });
        return;
      }
      existing.lastActivityAtMs = now;
    }

    const wsTicket = signSyncWsTicket({
      roomCode,
      syncRole,
      sessionRole: session.role,
      sessionCode: session.code,
    });
    const shareUrl = `${resolvePublicShareUrl()}/?view=bwj-wifi-ble&room=${encodeURIComponent(roomCode)}`;

    res.json({
      ok: true,
      roomCode,
      role: syncRole,
      wsTicket,
      shareUrl,
    });
  });

  const syncWss = new WebSocketServer({
    noServer: true,
    maxPayload: 256 * 1024,
  });

  syncWss.on('connection', (ws: WebSocket, _req: IncomingMessage, meta: TrackedSyncSocket) => {
    socketMeta.set(ws, meta);
    const room = syncRooms.get(meta.roomCode);
    if (!room) {
      ws.close(4004, 'Room closed');
      return;
    }

    room.lastActivityAtMs = Date.now();
    if (meta.syncRole === 'host') {
      room.hosts.add(ws);
    } else {
      room.viewers.add(ws);
    }

    sendJsonWs(ws, {
      type: 'ROOM_INIT',
      roomCode: room.roomCode,
      syncRole: meta.syncRole,
      hostCount: room.hosts.size,
      viewerCount: room.viewers.size,
      latestPayload: room.latestPayload,
      historySnapshot: room.historyBuffer,
    });
    broadcastRoomPresence(room);

    ws.on('pong', () => {
      const m = socketMeta.get(ws);
      if (m) m.isAlive = true;
    });

    ws.on('message', (rawData: RawData) => {
      const m = socketMeta.get(ws);
      if (!m) return;
      const targetRoom = syncRooms.get(m.roomCode);
      if (!targetRoom) return;

      let parsed: Record<string, unknown> | null = null;
      try {
        const text = typeof rawData === 'string' ? rawData : rawData.toString('utf8');
        const obj = JSON.parse(text) as unknown;
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
          parsed = obj as Record<string, unknown>;
        }
      } catch {
        return;
      }
      if (!parsed) return;

      const msgType = parsed.type;
      targetRoom.lastActivityAtMs = Date.now();

      if (msgType === 'TELEMETRY_SYNC') {
        if (m.syncRole !== 'host') return;
        const safePayload: Record<string, unknown> = {
          ...parsed,
          type: 'TELEMETRY_SYNC',
          sentAt: typeof parsed.sentAt === 'number' ? parsed.sentAt : Date.now(),
          isSimulating: m.sessionRole === 'ADMIN' ? Boolean(parsed.isSimulating) : false,
        };

        if (Array.isArray(parsed.historySnapshot)) {
          const validSamples = parsed.historySnapshot
            .filter(isValidTelemetrySampleObj)
            .slice(-MAX_SYNC_HISTORY);
          if (validSamples.length > 0) {
            targetRoom.historyBuffer = validSamples;
          }
        } else if (isValidTelemetrySampleObj(parsed.live)) {
          const liveObj = parsed.live;
          const prevLast = targetRoom.historyBuffer[targetRoom.historyBuffer.length - 1];
          if (!prevLast || prevLast.timestamp !== liveObj.timestamp) {
            targetRoom.historyBuffer.push(liveObj);
            if (targetRoom.historyBuffer.length > MAX_SYNC_HISTORY) {
              targetRoom.historyBuffer = targetRoom.historyBuffer.slice(-MAX_SYNC_HISTORY);
            }
          }
        }

        // Store compact latestPayload without duplicating historySnapshot
        const { historySnapshot: _omitHistory, ...compactLatest } = safePayload;
        targetRoom.latestPayload = compactLatest;

        const outText = JSON.stringify(safePayload);
        for (const viewerWs of targetRoom.viewers) {
          if (viewerWs.readyState === WebSocket.OPEN) {
            try {
              viewerWs.send(outText);
            } catch {
              // ignore transient send failure
            }
          }
        }
      } else if (msgType === 'APPLY_FUEL_TRIM') {
        if (!isValidFuelTrimMatrix(parsed.nextFuelTrimPct)) return;
        const forwardMsg = JSON.stringify({
          type: 'APPLY_FUEL_TRIM',
          nextFuelTrimPct: parsed.nextFuelTrimPct,
        });
        for (const hostWs of targetRoom.hosts) {
          if (hostWs.readyState === WebSocket.OPEN) {
            try {
              hostWs.send(forwardMsg);
            } catch {
              // ignore transient send failure
            }
          }
        }
      } else if (msgType === 'REQUEST_LATEST') {
        sendJsonWs(ws, {
          type: 'ROOM_INIT',
          roomCode: targetRoom.roomCode,
          syncRole: m.syncRole,
          hostCount: targetRoom.hosts.size,
          viewerCount: targetRoom.viewers.size,
          latestPayload: targetRoom.latestPayload,
          historySnapshot: targetRoom.historyBuffer,
        });
      }
    });

    const handleDisconnect = () => {
      const m = socketMeta.get(ws);
      if (!m) return;
      const targetRoom = syncRooms.get(m.roomCode);
      if (!targetRoom) return;
      targetRoom.hosts.delete(ws);
      targetRoom.viewers.delete(ws);
      targetRoom.lastActivityAtMs = Date.now();
      broadcastRoomPresence(targetRoom);
    };

    ws.on('close', handleDisconnect);
    ws.on('error', handleDisconnect);
  });

  const wsHeartbeatInterval = setInterval(() => {
    for (const client of syncWss.clients) {
      const meta = socketMeta.get(client);
      if (!meta) continue;
      if (!meta.isAlive) {
        client.terminate();
        continue;
      }
      meta.isAlive = false;
      try {
        client.ping();
      } catch {
        client.terminate();
      }
    }
    pruneIdleSyncRooms();
  }, 25_000);
  wsHeartbeatInterval.unref?.();

  let viteServer: Awaited<ReturnType<typeof createViteServer>> | null = null;
  // Vite or static build serving
  if (process.env.NODE_ENV !== 'production') {
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay extends HTMLElement {}
`);
    });
    viteServer = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(viteServer.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  runAutoExtendCheck();
  const autoExtendInterval = setInterval(() => {
    runAutoExtendCheck();
  }, 60_000);
  autoExtendInterval.unref?.();

  const pidFilePath = path.resolve(DATA_DIR, 'server.pid');
  const writeServerPid = () => {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(pidFilePath, String(process.pid), 'utf8');
    } catch {
      // ignore PID file write errors
    }
  };
  const removeServerPid = () => {
    try {
      if (fs.existsSync(pidFilePath)) {
        const current = fs.readFileSync(pidFilePath, 'utf8').trim();
        if (current === String(process.pid)) {
          fs.unlinkSync(pidFilePath);
        }
      }
    } catch {
      // ignore PID cleanup errors
    }
  };

  const stopStaleServerIfOwned = (): boolean => {
    try {
      if (!fs.existsSync(pidFilePath)) return false;
      const oldPid = Number(fs.readFileSync(pidFilePath, 'utf8').trim());
      if (!Number.isInteger(oldPid) || oldPid <= 1 || oldPid === process.pid) return false;
      const cmdlinePath = `/proc/${oldPid}/cmdline`;
      if (fs.existsSync(cmdlinePath)) {
        const cmdline = fs.readFileSync(cmdlinePath, 'utf8');
        if (!cmdline.includes('server.ts')) return false;
      }
      process.kill(oldPid, 'SIGTERM');
      return true;
    } catch {
      return false;
    }
  };

  let activeHttpServer: ReturnType<typeof app.listen> | null = null;
  let retryAttempted = false;

  const startListening = () => {
    const srv = app.listen(PORT, '0.0.0.0', () => {
      writeServerPid();
      console.log(`BWJ REMAP server listening on port ${PORT}`);
    });
    activeHttpServer = srv;

    srv.on('upgrade', (req: IncomingMessage, socket, head) => {
      let pathname = '';
      let roomParam = '';
      let ticketParam = '';
      try {
        const parsedUrl = new URL(req.url || '/', 'http://localhost');
        pathname = parsedUrl.pathname;
        roomParam = normalizeRoomCodeInput(parsedUrl.searchParams.get('room'));
        ticketParam = parsedUrl.searchParams.get('ticket') || '';
      } catch {
        socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }

      if (pathname !== '/ws/ecu-sync') {
        socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }

      const verifiedTicket = verifySyncWsTicket(ticketParam);
      if (
        !verifiedTicket ||
        verifiedTicket.sessionRole !== 'ADMIN' ||
        verifiedTicket.roomCode !== roomParam ||
        !VALID_SYNC_ROOM_REGEX.test(roomParam)
      ) {
        socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }

      let room = syncRooms.get(roomParam);
      if (!room) {
        if (verifiedTicket.syncRole === 'host') {
          const now = Date.now();
          room = {
            roomCode: roomParam,
            ownerCode: verifiedTicket.sessionCode,
            latestPayload: null,
            historyBuffer: [],
            hosts: new Set(),
            viewers: new Set(),
            createdAtMs: now,
            lastActivityAtMs: now,
          };
          syncRooms.set(roomParam, room);
        } else {
          socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
          socket.destroy();
          return;
        }
      }

      const meta: TrackedSyncSocket = {
        roomCode: roomParam,
        syncRole: verifiedTicket.syncRole,
        sessionRole: verifiedTicket.sessionRole,
        sessionCode: verifiedTicket.sessionCode,
        isAlive: true,
      };

      syncWss.handleUpgrade(req, socket, head, (ws) => {
        syncWss.emit('connection', ws, req, meta);
      });
    });

    srv.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'EADDRINUSE' && !retryAttempted) {
        retryAttempted = true;
        const signaled = stopStaleServerIfOwned();
        setTimeout(
          () => {
            startListening();
          },
          signaled ? 450 : 250
        );
        return;
      }
      console.error(`Server listen error on port ${PORT}:`, err.message);
      clearInterval(autoExtendInterval);
      clearInterval(wsHeartbeatInterval);
      removeServerPid();
      process.exit(1);
    });
  };

  startListening();

  const gracefulShutdown = () => {
    clearInterval(autoExtendInterval);
    clearInterval(wsHeartbeatInterval);
    for (const client of syncWss.clients) {
      try {
        client.close(1001, 'Server restarting');
      } catch {
        // ignore close error
      }
    }
    syncWss.close();
    removeServerPid();
    const closeVite = viteServer ? viteServer.close().catch(() => {}) : Promise.resolve();
    if (activeHttpServer) {
      activeHttpServer.close(() => {
        void closeVite.finally(() => process.exit(0));
      });
      setTimeout(() => process.exit(0), 1000).unref?.();
    } else {
      void closeVite.finally(() => process.exit(0));
    }
  };

  process.once('SIGTERM', gracefulShutdown);
  process.once('SIGINT', gracefulShutdown);
}

void startServer();
