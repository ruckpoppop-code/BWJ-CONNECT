export const DEFAULT_TRIAL_DAYS = 10;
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

export interface SystemConfigRecord {
  defaultDays: number;
  contactText: string;
  announcement: string;
  updatedAtMs: number;
}

export interface AccessSessionView {
  role: 'ADMIN' | 'USER';
  code: string;
  customerName: string;
  status: CodeStatus;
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
}

export interface AdminAuditLogRecord {
  id: string;
  action: AdminAuditAction;
  targetCode: string;
  detail: string;
  createdAtMs: number;
}

export interface AccessBootstrapInfo {
  adminConfigured: boolean;
  defaultDays: number;
  contactText: string;
  shareUrl?: string;
}

export interface AdminOverviewResponse {
  codes: AccessCodeRecord[];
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

async function apiRequest<T>(
  url: string,
  options: RequestInit = {},
  requireAuth = false
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (requireAuth) {
    if (!inMemoryToken) {
      throw new Error('กรุณากรอกรหัสเข้าใช้งานก่อนดำเนินการ');
    }
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  const res = await fetch(url, {
    ...options,
    headers,
  });

  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function fetchAccessBootstrap(): Promise<AccessBootstrapInfo> {
  return apiRequest<AccessBootstrapInfo>('/api/access/bootstrap');
}

export async function activateAccessCode(
  code: string,
  customerName?: string
): Promise<AccessSessionView> {
  const res = await apiRequest<{ token: string; session: AccessSessionView }>(
    '/api/access/activate',
    {
      method: 'POST',
      body: JSON.stringify({ code, customerName }),
    }
  );
  setAccessToken(res.token);
  return res.session;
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
  const res = await apiRequest<{ session: AccessSessionView }>('/api/access/me', {}, true);
  return res.session;
}

export async function adminFetchOverview(): Promise<AdminOverviewResponse> {
  return apiRequest<AdminOverviewResponse>('/api/admin/overview', {}, true);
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
    true
  );
  return res.code;
}

export async function adminSaveSystemPolicy(policy: {
  defaultDays: number;
  contactText: string;
  announcement: string;
}): Promise<SystemConfigRecord> {
  const res = await apiRequest<{ systemConfig: SystemConfigRecord }>(
    '/api/admin/policy',
    {
      method: 'POST',
      body: JSON.stringify(policy),
    },
    true
  );
  return res.systemConfig;
}
