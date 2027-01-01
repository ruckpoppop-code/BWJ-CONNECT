export const DEFAULT_TRIAL_DAYS = 1;
export const MS_PER_DAY = 24 * 60 * 60 * 1000;
export const DEFAULT_SHARE_APP_URL =
  'https://ais-pre-5ymkfwp74cnkzksmo6ejik-240150398858.asia-southeast1.run.app';

export function getShareableAppUrl(serverShareUrl?: string | null): string {
  if (typeof window !== 'undefined') {
    const { origin, hostname } = window.location;
    if (
      hostname &&
      hostname !== 'localhost' &&
      hostname !== '127.0.0.1' &&
      !hostname.startsWith('ais-dev-')
    ) {
      return origin.replace(/\/+$/, '');
    }
  }
  const candidate = (serverShareUrl || '').trim();
  if (candidate.startsWith('https://') || candidate.startsWith('http://')) {
    return candidate.replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined') {
    const { origin, hostname } = window.location;
    if (hostname && hostname !== 'localhost' && hostname !== '127.0.0.1') {
      if (hostname.startsWith('ais-dev-')) {
        return origin.replace('://ais-dev-', '://ais-pre-');
      }
      return origin;
    }
  }
  return DEFAULT_SHARE_APP_URL;
}

export function resolveApiBaseUrl(): string {
  const envBase = (import.meta.env?.VITE_API_BASE_URL as string | undefined)?.trim();
  if (envBase && (envBase.startsWith('https://') || envBase.startsWith('http://'))) {
    return envBase.replace(/\/+$/, '');
  }
  if (typeof window === 'undefined') return '';
  const { protocol, hostname, port } = window.location;
  const hasCapacitor = Boolean(
    (window as unknown as { Capacitor?: unknown }).Capacitor
  );
  if (
    hasCapacitor ||
    protocol === 'capacitor:' ||
    protocol === 'file:' ||
    (hostname === 'localhost' && port === '')
  ) {
    return DEFAULT_SHARE_APP_URL;
  }
  return '';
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

export const DEFAULT_LINE_GROUP_URL = 'https://line.me/R/ti/g/F-QnZqgKJV';

export function getSafeLineGroupUrl(raw?: string | null): string {
  const candidate = (raw || '').trim();
  if (candidate) {
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.toString();
      }
    } catch {
      // Fallback
    }
  }
  return DEFAULT_LINE_GROUP_URL;
}

export function normalizeApkDownloadUrl(raw?: string | null): string {
  const trimmed = (raw || '').trim().slice(0, 300);
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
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
    return '';
  }
}

export function getSafeOptionalHttpUrl(raw?: string | null): string {
  const trimmed = (raw || '').trim().slice(0, 300);
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Fallback
  }
  return '';
}

export interface SystemConfigRecord {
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

export interface AccessSessionView {
  role: 'ADMIN' | 'USER';
  code: string;
  phone?: string | null;
  customerName: string;
  status: CodeStatus;
  isPermanent?: boolean;
  planDays: number;
  activatedAtMs: number | null;
  expiresAtMs: number | null;
  systemConfig: SystemConfigRecord;
}

export interface AccessCodeRecord {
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

export function buildKeyMagicLink(shareUrl: string, code: string): string {
  const cleanBase = shareUrl.replace(/\/+$/, '');
  return `${cleanBase}/?key=${encodeURIComponent(code.trim().toUpperCase())}`;
}

export interface PermanentPhoneRecord {
  slot: number;
  phone: string;
  customerName: string;
  note: string;
  status: CodeStatus;
  createdAtMs: number;
  lastUsedAtMs: number | null;
  updatedAtMs: number;
}

export interface AdminAuditLogRecord {
  id: string;
  action: AdminAuditAction;
  targetCode: string;
  detail: string;
  createdAtMs: number;
}

export interface HomepageContentVersion {
  html: string;
  css: string;
  updatedAtMs: number;
}

export interface HomepageContentStore {
  draft: HomepageContentVersion;
  published: HomepageContentVersion;
}

export interface AccessBootstrapInfo {
  adminConfigured: boolean;
  defaultDays: number;
  contactText: string;
  lineGroupUrl?: string;
  apkDownloadUrl?: string;
  iosInstallUrl?: string;
  shareUrl?: string;
  maintenanceClosed?: boolean;
  maintenanceBannerTitle?: string;
  maintenanceBannerMessage?: string;
}

export interface AdminOverviewResponse {
  codes: AccessCodeRecord[];
  permanentPhones: PermanentPhoneRecord[];
  maxPhoneSlots: number;
  systemConfig: SystemConfigRecord;
  adminLogs: AdminAuditLogRecord[];
}

// Keep Bearer token strictly in JS memory (never localStorage/sessionStorage)
let inMemoryToken: string | null = null;

export function setAccessToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAccessToken(): string | null {
  return inMemoryToken;
}

export class ApiHttpError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function apiRequest<T>(
  url: string,
  options: RequestInit = {},
  requireAuth = false,
  allowCookieFallback = false
): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('X-Requested-With', 'BWJ-REMAP');
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (requireAuth) {
    if (inMemoryToken) {
      headers.set('Authorization', `Bearer ${inMemoryToken}`);
    } else if (!allowCookieFallback) {
      throw new ApiHttpError('กรุณากรอกรหัสหรือเบอร์โทรเข้าใช้งานก่อนดำเนินการ', 401);
    }
  }

  const baseUrl = url.startsWith('/api/') ? resolveApiBaseUrl() : '';
  const method = (options.method || 'GET').toUpperCase();
  const isRetryable =
    method === 'GET' ||
    url === '/api/access/phone-login' ||
    url === '/api/access/activate' ||
    url === '/api/admin/login';
  const maxAttempts = isRetryable ? 2 : 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller ? window.setTimeout(() => controller.abort(), 12_000) : null;
    try {
      const res = await fetch(`${baseUrl}${url}`, {
        ...options,
        credentials: 'include',
        headers,
        signal: options.signal ?? controller?.signal,
      });
      if (timeoutId !== null) window.clearTimeout(timeoutId);

      const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
      if (!res.ok) {
        if (attempt < maxAttempts && (res.status === 502 || res.status === 503 || res.status === 504)) {
          await new Promise((r) => setTimeout(r, 450));
          continue;
        }
        throw new ApiHttpError(data.error || `Request failed (${res.status})`, res.status);
      }
      return data;
    } catch (err) {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      if (err instanceof ApiHttpError) throw err;
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 450));
        continue;
      }
      const isAbort = err instanceof Error && err.name === 'AbortError';
      throw new ApiHttpError(
        isAbort
          ? 'เซิร์ฟเวอร์ตอบสนองช้า กรุณาลองใหม่อีกครั้ง'
          : 'เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่',
        0
      );
    }
  }

  throw new ApiHttpError('เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ', 0);
}

export async function fetchAccessBootstrap(): Promise<AccessBootstrapInfo> {
  return apiRequest<AccessBootstrapInfo>('/api/access/bootstrap');
}

export async function loginWithPhone(
  phone: string,
  customerName?: string
): Promise<AccessSessionView> {
  const res = await apiRequest<{ token: string; session: AccessSessionView }>(
    '/api/access/phone-login',
    {
      method: 'POST',
      body: JSON.stringify({ phone, customerName }),
    }
  );
  setAccessToken(res.token);
  return res.session;
}

const DEVICE_STORAGE_KEY = 'bwj_device_id_v1';
let inMemoryDeviceId: string | null = null;

export function getOrCreateClientDeviceId(): string {
  if (inMemoryDeviceId) return inMemoryDeviceId;
  if (typeof window !== 'undefined') {
    try {
      const existing = window.localStorage.getItem(DEVICE_STORAGE_KEY);
      if (existing && /^[a-zA-Z0-9_-]{12,64}$/.test(existing)) {
        inMemoryDeviceId = existing;
        return existing;
      }
    } catch {
      // Ignore storage access errors
    }
  }
  const fresh =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `dev_${crypto.randomUUID().replace(/-/g, '')}`
      : `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 14)}`;
  inMemoryDeviceId = fresh;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(DEVICE_STORAGE_KEY, fresh);
    } catch {
      // Ignore storage access errors
    }
  }
  return fresh;
}

export function syncClientDeviceId(deviceId?: string | null): void {
  if (!deviceId || !/^[a-zA-Z0-9_-]{12,64}$/.test(deviceId)) return;
  inMemoryDeviceId = deviceId;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(DEVICE_STORAGE_KEY, deviceId);
    } catch {
      // Ignore storage access errors
    }
  }
}

export async function activateAccessCode(
  code: string,
  customerName?: string
): Promise<AccessSessionView> {
  const deviceId = getOrCreateClientDeviceId();
  const res = await apiRequest<{ token: string; session: AccessSessionView; deviceId?: string }>(
    '/api/access/activate',
    {
      method: 'POST',
      body: JSON.stringify({
        code,
        customerName,
        deviceId,
        deviceInfo: typeof navigator !== 'undefined' ? navigator.userAgent : 'Mobile / PWA',
      }),
    }
  );
  setAccessToken(res.token);
  syncClientDeviceId(res.deviceId);
  return res.session;
}

export async function logoutSession(): Promise<void> {
  setAccessToken(null);
  try {
    await apiRequest<{ ok: boolean }>('/api/access/logout', { method: 'POST' });
  } catch {
    // Ignore logout network error
  }
}

export async function claimAdminPasscode(passcode: string): Promise<AccessSessionView> {
  const res = await apiRequest<{ token: string; session: AccessSessionView }>(
    '/api/admin/claim',
    {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    }
  );
  setAccessToken(res.token);
  return res.session;
}

export async function loginAdminPasscode(passcode: string): Promise<AccessSessionView> {
  const res = await apiRequest<{ token: string; session: AccessSessionView }>(
    '/api/admin/login',
    {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    }
  );
  setAccessToken(res.token);
  return res.session;
}

export async function fetchCurrentAccessSession(): Promise<AccessSessionView> {
  const res = await apiRequest<{ token?: string; session: AccessSessionView }>(
    '/api/access/me',
    {},
    true,
    true
  );
  if (res.token) {
    setAccessToken(res.token);
  }
  return res.session;
}

export async function adminFetchOverview(): Promise<AdminOverviewResponse> {
  return apiRequest<AdminOverviewResponse>('/api/admin/overview', {}, true, true);
}

export async function adminCreateAccessCode(payload: {
  customerName: string;
  days: number;
  note: string;
}): Promise<AccessCodeRecord> {
  const res = await apiRequest<{ code: AccessCodeRecord }>(
    '/api/admin/codes',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    true,
    true
  );
  return res.code;
}

export async function adminCreateAccessCodesBatch(payload: {
  customerName: string;
  days: number;
  note: string;
  quantity: number;
}): Promise<AccessCodeRecord[]> {
  const res = await apiRequest<{ codes: AccessCodeRecord[] }>(
    '/api/admin/codes/batch',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    true,
    true
  );
  return res.codes;
}

export async function adminMarkCodeSent(
  code: string,
  channel: string
): Promise<AccessCodeRecord> {
  const res = await apiRequest<{ code: AccessCodeRecord }>(
    `/api/admin/codes/${encodeURIComponent(code)}/sent`,
    {
      method: 'POST',
      body: JSON.stringify({ channel }),
    },
    true,
    true
  );
  return res.code;
}

export async function adminExtendAccessCode(
  code: string,
  days: number,
  resetFromNow = false
): Promise<AccessCodeRecord> {
  const res = await apiRequest<{ code: AccessCodeRecord }>(
    `/api/admin/codes/${encodeURIComponent(code)}/extend`,
    {
      method: 'POST',
      body: JSON.stringify({ days, resetFromNow }),
    },
    true,
    true
  );
  return res.code;
}

export async function adminSetCodeStatus(
  code: string,
  status: CodeStatus
): Promise<AccessCodeRecord> {
  const res = await apiRequest<{ code: AccessCodeRecord }>(
    `/api/admin/codes/${encodeURIComponent(code)}/status`,
    {
      method: 'POST',
      body: JSON.stringify({ status }),
    },
    true,
    true
  );
  return res.code;
}

export async function adminUpdateCodeNote(
  code: string,
  note: string,
  customerName?: string
): Promise<AccessCodeRecord> {
  const res = await apiRequest<{ code: AccessCodeRecord }>(
    `/api/admin/codes/${encodeURIComponent(code)}/note`,
    {
      method: 'POST',
      body: JSON.stringify({ note, customerName }),
    },
    true,
    true
  );
  return res.code;
}

export async function adminResetCodeDevice(code: string): Promise<AccessCodeRecord> {
  const res = await apiRequest<{ code: AccessCodeRecord }>(
    `/api/admin/codes/${encodeURIComponent(code)}/reset-device`,
    { method: 'POST' },
    true,
    true
  );
  return res.code;
}

export type BulkExtendScope =
  | 'EXPIRED'
  | 'EXPIRING'
  | 'EXPIRED_AND_EXPIRING'
  | 'ALL_ACTIVE';

export interface KeyHealthCheckReport {
  checkedAtMs: number;
  totalCodes: number;
  totalPhones: number;
  waitingCount: number;
  activeCount: number;
  expiringCount: number;
  expiredCount: number;
  suspendedCount: number;
  boundDeviceCount: number;
  autoExtendEnabledCount: number;
  monitoredLongTermCount?: number;
  repairedCount: number;
  autoExtendedCount: number;
  autoExtendedCodes: string[];
  issues: string[];
  codes: AccessCodeRecord[];
}

export async function adminCheckAllKeys(): Promise<KeyHealthCheckReport> {
  return apiRequest<KeyHealthCheckReport>(
    '/api/admin/codes/check-all',
    { method: 'POST' },
    true,
    true
  );
}

export async function adminBulkExtendCodes(
  scope: BulkExtendScope,
  days?: number
): Promise<{
  extendedCount: number;
  extendedCodes: string[];
  days: number;
  codes: AccessCodeRecord[];
}> {
  return apiRequest<{
    extendedCount: number;
    extendedCodes: string[];
    days: number;
    codes: AccessCodeRecord[];
  }>(
    '/api/admin/codes/bulk-extend',
    {
      method: 'POST',
      body: JSON.stringify({ scope, days }),
    },
    true,
    true
  );
}

export async function adminSetCodeAutoExtend(
  code: string,
  enabled: boolean
): Promise<{ code: AccessCodeRecord; autoExtendedNow: boolean }> {
  return apiRequest<{ code: AccessCodeRecord; autoExtendedNow: boolean }>(
    `/api/admin/codes/${encodeURIComponent(code)}/auto-extend`,
    {
      method: 'POST',
      body: JSON.stringify({ enabled }),
    },
    true,
    true
  );
}

export async function adminBatchUpdateCodeSlots(
  entries: Array<{
    code: string;
    customerName?: string;
    note?: string;
    status?: CodeStatus;
    autoExtend?: boolean;
  }>
): Promise<{ updatedCount: number; codes: AccessCodeRecord[] }> {
  return apiRequest<{ updatedCount: number; codes: AccessCodeRecord[] }>(
    '/api/admin/codes/batch-update',
    {
      method: 'POST',
      body: JSON.stringify({ entries }),
    },
    true,
    true
  );
}

export async function adminSaveSystemPolicy(policy: {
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
}): Promise<{ systemConfig: SystemConfigRecord; autoExtendedCount?: number }> {
  return apiRequest<{ systemConfig: SystemConfigRecord; autoExtendedCount?: number }>(
    '/api/admin/policy',
    {
      method: 'POST',
      body: JSON.stringify(policy),
    },
    true,
    true
  );
}

export async function fetchPublishedHomepageContent(): Promise<HomepageContentVersion> {
  const res = await apiRequest<{ published: HomepageContentVersion }>(
    '/api/homepage-content'
  );
  return res.published;
}

export async function adminFetchHomepageContent(): Promise<HomepageContentStore> {
  return apiRequest<HomepageContentStore>(
    '/api/admin/homepage-content',
    {},
    true,
    true
  );
}

export async function adminSaveHomepageDraft(payload: {
  html: string;
  css: string;
}): Promise<HomepageContentStore> {
  return apiRequest<HomepageContentStore>(
    '/api/admin/homepage-content/draft',
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    },
    true,
    true
  );
}

export async function adminPublishHomepageContent(): Promise<HomepageContentStore> {
  return apiRequest<HomepageContentStore>(
    '/api/admin/homepage-content/publish',
    {
      method: 'POST',
    },
    true,
    true
  );
}

export async function adminPushCustomerUpdate(payload: {
  appVersion?: string;
  announcement?: string;
}): Promise<SystemConfigRecord> {
  const res = await apiRequest<{ systemConfig: SystemConfigRecord }>(
    '/api/admin/push-update',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    true,
    true
  );
  return res.systemConfig;
}

export async function adminSavePermanentPhones(
  slots: Array<{
    slot: number;
    phone: string;
    customerName: string;
    note: string;
    status: CodeStatus;
  }>
): Promise<PermanentPhoneRecord[]> {
  const res = await apiRequest<{ permanentPhones: PermanentPhoneRecord[] }>(
    '/api/admin/phones/batch',
    {
      method: 'POST',
      body: JSON.stringify({ slots }),
    },
    true,
    true
  );
  return res.permanentPhones;
}

export async function adminSetPhoneStatus(
  phone: string,
  status: CodeStatus
): Promise<PermanentPhoneRecord> {
  const res = await apiRequest<{ phoneRecord: PermanentPhoneRecord }>(
    `/api/admin/phones/${encodeURIComponent(phone)}/status`,
    {
      method: 'POST',
      body: JSON.stringify({ status }),
    },
    true,
    true
  );
  return res.phoneRecord;
}

export async function adminDeletePhone(phone: string): Promise<void> {
  await apiRequest<{ ok: boolean }>(
    `/api/admin/phones/${encodeURIComponent(phone)}`,
    { method: 'DELETE' },
    true,
    true
  );
}

export interface PendingAccessRequestRecord {
  id: string;
  phoneOrCode: string;
  customerName: string;
  deviceInfo: string;
  createdAtMs: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  issuedCode?: string;
}

export interface PendingRequestStatusResponse {
  found: boolean;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | null;
  issuedCode: string | null;
  customerName?: string;
}

export async function requestAccessPermission(
  phoneOrCode: string,
  customerName?: string
): Promise<{ ok: boolean; message: string }> {
  return apiRequest<{ ok: boolean; message: string }>('/api/access/request', {
    method: 'POST',
    body: JSON.stringify({ phoneOrCode, customerName, deviceInfo: navigator.userAgent }),
  });
}

export async function checkPendingRequestStatus(
  phoneOrCode: string
): Promise<PendingRequestStatusResponse> {
  return apiRequest<PendingRequestStatusResponse>(
    `/api/access/request-status?phoneOrCode=${encodeURIComponent(phoneOrCode.trim())}`
  );
}

export async function adminFetchPendingRequests(): Promise<PendingAccessRequestRecord[]> {
  const res = await apiRequest<{ pendingRequests: PendingAccessRequestRecord[] }>(
    '/api/admin/pending',
    {},
    true,
    true
  );
  return res.pendingRequests;
}

export async function adminApprovePendingRequest(
  id: string,
  options?: { mode?: 'AUTO' | 'CODE' | 'PHONE'; days?: number }
): Promise<{
  ok: boolean;
  approvedRequest?: PendingAccessRequestRecord;
  issuedCode?: AccessCodeRecord;
  permanentPhone?: PermanentPhoneRecord;
}> {
  return apiRequest<{
    ok: boolean;
    approvedRequest?: PendingAccessRequestRecord;
    issuedCode?: AccessCodeRecord;
    permanentPhone?: PermanentPhoneRecord;
  }>(
    `/api/admin/pending/${encodeURIComponent(id)}/approve`,
    {
      method: 'POST',
      body: JSON.stringify(options ?? {}),
    },
    true,
    true
  );
}

export async function adminRejectPendingRequest(id: string): Promise<void> {
  await apiRequest<{ ok: boolean }>(
    `/api/admin/pending/${encodeURIComponent(id)}/reject`,
    { method: 'POST' },
    true,
    true
  );
}

export type IssueSeverity = 'HIGH' | 'MEDIUM' | 'LOW';
export type IssueStatus = 'OPEN' | 'RESOLVED';

export interface IssueReportRecord {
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

export interface CreateIssueReportInput {
  vehicleModel: string;
  ecuCode: string;
  headerMode: string;
  ecmId?: string;
  otgConnected: boolean;
  category: string;
  severity: IssueSeverity;
  message: string;
}

export function buildLineShareMessageUrl(text: string): string {
  return `https://line.me/R/share?text=${encodeURIComponent(text)}`;
}

export function formatIssueReportForLine(report: {
  reporterCode?: string;
  reporterName?: string;
  vehicleModel: string;
  ecuCode: string;
  headerMode: string;
  ecmId?: string;
  otgConnected: boolean;
  category: string;
  severity: IssueSeverity;
  message: string;
  status?: IssueStatus;
  adminReply?: string;
}): string {
  const sevLabel =
    report.severity === 'HIGH' ? 'ด่วนมาก' : report.severity === 'LOW' ? 'ทั่วไป' : 'ปานกลาง';
  const lines = [
    '[แจ้งปัญหาใช้งาน BWJ REMAP]',
    `หมวดหมู่: ${report.category} (${sevLabel})`,
    `รุ่นรถ / กล่อง: ${report.vehicleModel} · ${report.ecuCode}`,
    `Header OTG: ${report.headerMode} · สถานะสาย: ${report.otgConnected ? 'เชื่อมต่อแล้ว' : 'ยังไม่เชื่อมต่อ'}${
      report.ecmId ? ` · ECM ID: ${report.ecmId}` : ''
    }`,
  ];
  if (report.reporterName || report.reporterCode) {
    lines.push(
      `ผู้แจ้ง: ${report.reporterName || report.reporterCode}${
        report.reporterCode && report.reporterName !== report.reporterCode
          ? ` (${report.reporterCode})`
          : ''
      }`
    );
  }
  lines.push(`อาการที่พบ: ${report.message}`);
  if (report.adminReply) {
    lines.push(`คำตอบแอดมิน: ${report.adminReply}`);
  }
  return lines.join('\n');
}

export async function fetchIssueReports(): Promise<IssueReportRecord[]> {
  const res = await apiRequest<{ issueReports: IssueReportRecord[] }>(
    '/api/issues',
    {},
    true,
    true
  );
  return res.issueReports;
}

export async function submitIssueReport(
  input: CreateIssueReportInput
): Promise<IssueReportRecord> {
  const res = await apiRequest<{ issueReport: IssueReportRecord }>(
    '/api/issues',
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
    true,
    true
  );
  return res.issueReport;
}

export async function adminUpdateIssueReport(
  id: string,
  payload: { status?: IssueStatus; adminReply?: string }
): Promise<IssueReportRecord> {
  const res = await apiRequest<{ issueReport: IssueReportRecord }>(
    `/api/admin/issues/${encodeURIComponent(id)}`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    true,
    true
  );
  return res.issueReport;
}

export async function adminDeleteIssueReport(id: string): Promise<void> {
  await apiRequest<{ ok: boolean }>(
    `/api/admin/issues/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    true,
    true
  );
}

export type VaultFileKind = 'BIN' | 'XDF';

export interface SharedVaultFileRecord {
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

export interface UploadAdminVaultFileInput {
  kind: VaultFileKind;
  fileName: string;
  ecuCode: string;
  modelLabel: string;
  stageLabel: string;
  fuelSpec?: string;
  revLimitRpm?: number | null;
  checksumHex?: string;
  tableCount?: number;
  scalarCount?: number;
  notes?: string;
  binBytes?: Uint8Array;
  xmlContent?: string;
}

function uint8ToBase64(bytes: Uint8Array): string {
  const CHUNK_SIZE = 8192;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
    const slice = bytes.subarray(i, Math.min(i + CHUNK_SIZE, bytes.length));
    let chunk = '';
    for (let j = 0; j < slice.length; j += 1) {
      chunk += String.fromCharCode(slice[j]);
    }
    parts.push(chunk);
  }
  return btoa(parts.join(''));
}

function base64ToUint8(b64: string): Uint8Array {
  const binStr = atob(b64);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i += 1) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return bytes;
}

export async function fetchSharedVaultFiles(): Promise<SharedVaultFileRecord[]> {
  const res = await apiRequest<{ files: SharedVaultFileRecord[] }>(
    '/api/vault/files',
    {},
    true,
    true
  );
  return res.files;
}

export async function fetchSharedVaultFileBin(id: string): Promise<{
  file: SharedVaultFileRecord;
  bytes: Uint8Array;
}> {
  const res = await apiRequest<{
    file: SharedVaultFileRecord;
    contentBase64?: string;
  }>(`/api/vault/files/${encodeURIComponent(id)}/content`, {}, true, true);
  if (!res.contentBase64) {
    throw new Error('ไม่พบข้อมูลไบนารีของไฟล์นี้');
  }
  return {
    file: res.file,
    bytes: base64ToUint8(res.contentBase64),
  };
}

export async function fetchSharedVaultFileXdf(id: string): Promise<{
  file: SharedVaultFileRecord;
  xmlContent: string;
}> {
  const res = await apiRequest<{
    file: SharedVaultFileRecord;
    xmlContent?: string;
  }>(`/api/vault/files/${encodeURIComponent(id)}/content`, {}, true, true);
  if (typeof res.xmlContent !== 'string') {
    throw new Error('ไม่พบข้อมูล XML ของไฟล์ XDF นี้');
  }
  return {
    file: res.file,
    xmlContent: res.xmlContent,
  };
}

export async function adminUploadVaultFile(
  input: UploadAdminVaultFileInput
): Promise<SharedVaultFileRecord> {
  const payload: Record<string, unknown> = {
    kind: input.kind,
    fileName: input.fileName,
    ecuCode: input.ecuCode,
    modelLabel: input.modelLabel,
    stageLabel: input.stageLabel,
    fuelSpec: input.fuelSpec ?? 'Gasohol 95 / E20',
    revLimitRpm: input.revLimitRpm ?? null,
    checksumHex: input.checksumHex ?? '0xAUTO',
    tableCount: input.tableCount ?? 0,
    scalarCount: input.scalarCount ?? 0,
    notes: input.notes ?? '',
  };
  if (input.kind === 'BIN') {
    if (!input.binBytes || input.binBytes.length === 0) {
      throw new Error('กรุณาเลือกไฟล์ .BIN หรือ .ROM');
    }
    payload.contentBase64 = uint8ToBase64(input.binBytes);
  } else {
    if (!input.xmlContent) {
      throw new Error('กรุณาเลือกไฟล์ .XDF หรือ .XML');
    }
    payload.xmlContent = input.xmlContent;
  }

  const res = await apiRequest<{ file: SharedVaultFileRecord }>(
    '/api/admin/vault/files',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    true,
    true
  );
  return res.file;
}

export async function adminDeleteVaultFile(id: string): Promise<void> {
  await apiRequest<{ ok: boolean }>(
    `/api/admin/vault/files/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    true,
    true
  );
}

export interface FlashSessionLogRecord {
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

export interface CreateFlashLogInput {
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
}

export async function submitFlashSessionLog(
  input: CreateFlashLogInput
): Promise<FlashSessionLogRecord> {
  const res = await apiRequest<{ flashLog: FlashSessionLogRecord }>(
    '/api/flash-logs',
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
    true,
    true
  );
  return res.flashLog;
}

export async function fetchFlashSessionLogs(
  phoneOrCode?: string
): Promise<FlashSessionLogRecord[]> {
  const qs = phoneOrCode?.trim()
    ? `?phone=${encodeURIComponent(phoneOrCode.trim())}`
    : '';
  const res = await apiRequest<{ flashLogs: FlashSessionLogRecord[] }>(
    `/api/flash-logs${qs}`,
    {},
    true,
    true
  );
  return res.flashLogs;
}

export async function adminDeleteFlashSessionLog(id: string): Promise<void> {
  await apiRequest<{ ok: boolean }>(
    `/api/admin/flash-logs/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    true,
    true
  );
}

export interface CrossDeviceSyncJoinResponse {
  ok: boolean;
  roomCode: string;
  role: 'host' | 'viewer';
  wsTicket: string;
  shareUrl: string;
}

export async function joinCrossDeviceSyncRoom(params: {
  role: 'host' | 'viewer';
  roomCode?: string;
}): Promise<CrossDeviceSyncJoinResponse> {
  return apiRequest<CrossDeviceSyncJoinResponse>(
    '/api/sync-room/join',
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
    true,
    true
  );
}
