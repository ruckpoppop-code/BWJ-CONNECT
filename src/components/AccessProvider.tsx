import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessSessionView,
  ApiHttpError,
  DEFAULT_TRIAL_DAYS,
  MS_PER_DAY,
  SystemConfigRecord,
  activateAccessCode,
  claimAdminPasscode,
  fetchAccessBootstrap,
  fetchCurrentAccessSession,
  getShareableAppUrl,
  loginAdminPasscode,
  loginWithPhone,
  logoutSession,
} from '../lib/accessClient';

export interface AccessControlState {
  isAdmin: boolean;
  isPermanent: boolean;
  isExpired: boolean;
  isSuspended: boolean;
  isAccessAllowed: boolean;
  expiresAtMs: number | null;
  remainingMs: number;
  remainingDays: number;
  remainingHours: number;
  planDays: number;
}

interface AccessContextValue {
  session: AccessSessionView | null;
  isBootstrapping: boolean;
  autoKeyError: string | null;
  clearAutoKeyError: () => void;
  systemConfig: SystemConfigRecord | null;
  shareUrl: string;
  apkDownloadUrl: string;
  iosInstallUrl: string;
  accessState: AccessControlState;
  hasAppUpdate: boolean;
  latestAppVersion: string;
  applyAppUpdate: () => void;
  rememberKey: boolean;
  setRememberKey: (enabled: boolean) => void;
  forgetSavedKey: () => void;
  enterWithCode: (code: string, customerName?: string, options?: { remember?: boolean }) => Promise<void>;
  enterWithPhone: (phone: string, customerName?: string, options?: { remember?: boolean }) => Promise<void>;
  enterAuto: (input: string, customerName?: string, options?: { remember?: boolean }) => Promise<void>;
  claimAdmin: (passcode: string) => Promise<void>;
  enterAsAdmin: (passcode: string) => Promise<void>;
  commitSession: (next: AccessSessionView) => void;
  refreshSession: () => Promise<boolean>;
  signOut: () => void;
}

const AccessContext = createContext<AccessContextValue | null>(null);
const CLIENT_APP_VERSION = '2026.12.30-1';
const ACK_APP_VERSION_KEY = 'bwj_ack_app_version_v1';

export function sanitizeAccessInput(raw: string): string {
  return raw
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[๐-๙]/g, (ch) => String('๐๑๒๓๔๕๖๗๘๙'.indexOf(ch)))
    .replace(/[–—−]/g, '-')
    .trim();
}

export function looksLikePhoneInput(raw: string): boolean {
  const trimmed = sanitizeAccessInput(raw);
  if (!trimmed || /[a-zA-Z]/.test(trimmed)) return false;
  let digits = trimmed.replace(/[\s().-]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  if (digits.startsWith('66') && digits.length >= 10 && digits.length <= 11) {
    digits = `0${digits.slice(2)}`;
  }
  return /^0\d{8,9}$/.test(digits);
}

export const AccessProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<AccessSessionView | null>(null);
  const [isBootstrapping, setIsBootstrapping] = useState<boolean>(true);
  const [autoKeyError, setAutoKeyError] = useState<string | null>(null);
  const [shareUrl, setShareUrl] = useState<string>(() => getShareableAppUrl());
  const [bootstrapApkUrl, setBootstrapApkUrl] = useState<string>('');
  const [bootstrapIosUrl, setBootstrapIosUrl] = useState<string>('');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [hasAppUpdate, setHasAppUpdate] = useState<boolean>(false);
  const [rememberKey, setRememberKeyState] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      return window.localStorage.getItem('bwj_remember_login_key') !== 'false';
    } catch {
      return true;
    }
  });
  const initialReleaseMsRef = useRef<number | null>(null);
  const sessionRef = useRef<AccessSessionView | null>(null);
  sessionRef.current = session;
  const refreshPromiseRef = useRef<Promise<boolean> | null>(null);

  const setRememberKey = useCallback((enabled: boolean) => {
    setRememberKeyState(enabled);
    try {
      window.localStorage.setItem('bwj_remember_login_key', enabled ? 'true' : 'false');
      if (!enabled) {
        window.localStorage.removeItem('bwj_saved_login_key');
      }
    } catch {
      // ignore
    }
  }, []);

  const forgetSavedKey = useCallback(() => {
    try {
      window.localStorage.removeItem('bwj_saved_login_key');
      window.localStorage.removeItem('bwj_user_signed_out');
    } catch {
      // ignore
    }
  }, []);

  const clearAutoKeyError = useCallback(() => setAutoKeyError(null), []);

  useEffect(() => {
    fetchAccessBootstrap()
      .then((info) => {
        if (info.shareUrl) {
          setShareUrl(getShareableAppUrl(info.shareUrl));
        }
        if (typeof info.apkDownloadUrl === 'string') {
          setBootstrapApkUrl(info.apkDownloadUrl);
        }
        if (typeof info.iosInstallUrl === 'string') {
          setBootstrapIosUrl(info.iosInstallUrl);
        }
      })
      .catch(() => {
        // Fallback already populated
      });
  }, []);

  // Automatic login on page load: prioritize ?key= magic link from admin or HttpOnly session cookie
  useEffect(() => {
    let cancelled = false;

    const bootstrapAccess = async () => {
      let keyFromUrl = '';
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        const rawKey = (params.get('key') || params.get('code') || '').trim();
        if (rawKey) {
          keyFromUrl = rawKey.toUpperCase();
          params.delete('key');
          params.delete('code');
          const remainingQuery = params.toString();
          const cleanUrl =
            window.location.pathname +
            (remainingQuery ? `?${remainingQuery}` : '') +
            window.location.hash;
          window.history.replaceState({}, '', cleanUrl);
        }
      }

      if (keyFromUrl) {
        try {
          const activated = await activateAccessCode(keyFromUrl);
          if (!cancelled) {
            setSession(activated);
            setNowMs(Date.now());
            try {
              window.localStorage.setItem('bwj_saved_login_key', keyFromUrl);
              window.localStorage.removeItem('bwj_user_signed_out');
            } catch {
              // ignore
            }
            setIsBootstrapping(false);
          }
          return;
        } catch (err) {
          if (!cancelled) {
            setAutoKeyError(
              err instanceof Error
                ? `คีย์ ${keyFromUrl}: ${err.message}`
                : `ไม่สามารถเปิดใช้คีย์ ${keyFromUrl} ได้`
            );
          }
        }
      }

      let restoredSession = false;
      try {
        const restored = await fetchCurrentAccessSession();
        if (!cancelled && restored) {
          setSession(restored);
          setNowMs(Date.now());
          restoredSession = true;
          if (restored.role === 'USER' && restored.code) {
            try {
              const prefRemember = window.localStorage.getItem('bwj_remember_login_key') !== 'false';
              if (prefRemember) {
                const candidate = (restored.phone || restored.code).trim();
                if (candidate) {
                  window.localStorage.setItem('bwj_saved_login_key', candidate);
                }
              }
            } catch {
              // ignore
            }
          }
        }
      } catch (err) {
        if (!cancelled && err instanceof ApiHttpError && err.status === 403) {
          setAutoKeyError(err.message);
        }
      }

      // If no active session was restored and user hasn't explicitly signed out this session, auto-login with registered key
      if (!restoredSession && !cancelled) {
        let isManualSignedOut = false;
        let storedKey = '';
        let prefRemember = true;
        try {
          prefRemember = window.localStorage.getItem('bwj_remember_login_key') !== 'false';
          isManualSignedOut = window.localStorage.getItem('bwj_user_signed_out') === 'true';
          storedKey = sanitizeAccessInput(window.localStorage.getItem('bwj_saved_login_key') || '');
        } catch {
          // ignore
        }

        const candidateKey = prefRemember ? storedKey : '';
        if (!isManualSignedOut && candidateKey) {
          try {
            const normalized = looksLikePhoneInput(candidateKey)
              ? candidateKey
              : candidateKey.toUpperCase().replace(/\s+/g, '');
            const autoLoginSession = looksLikePhoneInput(normalized)
              ? await loginWithPhone(normalized)
              : await activateAccessCode(normalized);
            if (!cancelled && autoLoginSession) {
              setSession(autoLoginSession);
              setNowMs(Date.now());
              try {
                window.localStorage.setItem('bwj_saved_login_key', normalized);
              } catch {
                // ignore
              }
            }
          } catch (err) {
            if (!cancelled && err instanceof ApiHttpError && (err.status === 401 || err.status === 403)) {
              setAutoKeyError(err.message);
            }
          }
        }
      }

      if (!cancelled) {
        setIsBootstrapping(false);
      }
    };

    void bootstrapAccess();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const refreshSession = useCallback(async (): Promise<boolean> => {
    if (refreshPromiseRef.current) {
      return refreshPromiseRef.current;
    }

    const run = (async () => {
      try {
        const next = await fetchCurrentAccessSession();
        setSession(next);
        setNowMs(Date.now());
        return true;
      } catch (err) {
        if (err instanceof ApiHttpError && err.status === 401 && sessionRef.current?.role !== 'ADMIN') {
          let isManualSignedOut = false;
          let savedKey = '';
          let prefRemember = true;
          try {
            prefRemember = window.localStorage.getItem('bwj_remember_login_key') !== 'false';
            isManualSignedOut = window.localStorage.getItem('bwj_user_signed_out') === 'true';
            savedKey = sanitizeAccessInput(window.localStorage.getItem('bwj_saved_login_key') || '');
          } catch {
            // ignore
          }
          if (prefRemember && !isManualSignedOut && savedKey) {
            try {
              const recovered = looksLikePhoneInput(savedKey)
                ? await loginWithPhone(savedKey)
                : await activateAccessCode(savedKey.toUpperCase().replace(/\s+/g, ''));
              setSession(recovered);
              setNowMs(Date.now());
              return true;
            } catch (reAuthErr) {
              if (
                reAuthErr instanceof ApiHttpError &&
                (reAuthErr.status === 401 || reAuthErr.status === 403)
              ) {
                setSession(null);
                setAutoKeyError(reAuthErr.message);
              }
              return false;
            }
          }
        }

        if (err instanceof ApiHttpError && (err.status === 401 || err.status === 403)) {
          setSession(null);
          setAutoKeyError(err.message);
        }
        return false;
      } finally {
        refreshPromiseRef.current = null;
      }
    })();

    refreshPromiseRef.current = run;
    return run;
  }, []);

  useEffect(() => {
    const releaseMs = session?.systemConfig?.releaseUpdatedAtMs;
    const serverVer = session?.systemConfig?.appVersion?.trim() || '';

    let ackVer = '';
    try {
      ackVer = window.localStorage.getItem(ACK_APP_VERSION_KEY) || '';
    } catch {
      // ignore
    }

    const versionMismatch =
      Boolean(serverVer) &&
      serverVer !== CLIENT_APP_VERSION &&
      ackVer !== serverVer;

    let releaseAdvanced = false;
    if (typeof releaseMs === 'number' && releaseMs > 0) {
      if (initialReleaseMsRef.current === null) {
        initialReleaseMsRef.current = releaseMs;
      } else if (releaseMs > initialReleaseMsRef.current) {
        releaseAdvanced = true;
      }
    }

    if (versionMismatch || releaseAdvanced) {
      setHasAppUpdate(true);
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker
          .getRegistration()
          .then((reg) => reg?.update())
          .catch(() => {});
      }
    }
  }, [session?.systemConfig?.releaseUpdatedAtMs, session?.systemConfig?.appVersion]);

  const applyAppUpdate = useCallback(() => {
    const serverVer = session?.systemConfig?.appVersion?.trim() || '';
    if (serverVer) {
      try {
        window.localStorage.setItem(ACK_APP_VERSION_KEY, serverVer);
      } catch {
        // ignore
      }
    }
    const finishReload = () => {
      window.location.reload();
    };
    const clearCaches =
      typeof window !== 'undefined' && 'caches' in window
        ? window.caches
            .keys()
            .then((keys) => Promise.all(keys.map((k) => window.caches.delete(k))))
            .catch(() => {})
        : Promise.resolve();

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      Promise.all([
        clearCaches,
        navigator.serviceWorker
          .getRegistration()
          .then(async (reg) => {
            if (!reg) return;
            await reg.update().catch(() => {});
            if (reg.waiting) {
              reg.waiting.postMessage({ type: 'SKIP_WAITING' });
            } else if (reg.installing) {
              await Promise.race([
                new Promise<void>((resolve) => {
                  reg.installing?.addEventListener('statechange', () => {
                    if (reg.waiting) {
                      reg.waiting.postMessage({ type: 'SKIP_WAITING' });
                      resolve();
                    } else if (reg.installing?.state === 'activated') {
                      resolve();
                    }
                  });
                }),
                new Promise<void>((resolve) => setTimeout(resolve, 1800)),
              ]);
            }
          })
          .catch(() => {}),
      ]).finally(finishReload);
      return;
    }
    clearCaches.finally(finishReload);
  }, [session?.systemConfig?.appVersion]);

  useEffect(() => {
    if (!session) return;
    const poller = window.setInterval(() => {
      void refreshSession();
    }, 30_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void refreshSession();
      }
    };
    const onPageShow = (ev: PageTransitionEvent) => {
      if (ev.persisted) {
        void refreshSession();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.clearInterval(poller);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [session, refreshSession]);

  const accessState = useMemo<AccessControlState>(() => {
    const isAdmin = session?.role === 'ADMIN';
    const isPermanent = Boolean(session?.isPermanent) || isAdmin;
    const expiresAtMs = isPermanent
      ? null
      : (session?.expiresAtMs ?? nowMs + DEFAULT_TRIAL_DAYS * MS_PER_DAY);
    const remainingMs =
      isPermanent || expiresAtMs === null
        ? Number.MAX_SAFE_INTEGER
        : Math.max(0, expiresAtMs - nowMs);
    const remainingDays = isPermanent ? 9999 : Math.floor(remainingMs / MS_PER_DAY);
    const remainingHours = isPermanent
      ? 0
      : Math.floor((remainingMs % MS_PER_DAY) / (60 * 60 * 1000));
    const isExpired = Boolean(session) && !isPermanent && remainingMs <= 0;
    const isSuspended = Boolean(session) && !isAdmin && session?.status === 'SUSPENDED';

    return {
      isAdmin,
      isPermanent,
      isExpired,
      isSuspended,
      isAccessAllowed: Boolean(session) && (isAdmin || (!isExpired && !isSuspended)),
      expiresAtMs,
      remainingMs,
      remainingDays,
      remainingHours,
      planDays: isPermanent ? 0 : (session?.planDays ?? DEFAULT_TRIAL_DAYS),
    };
  }, [session, nowMs]);

  const enterWithCode = useCallback(
    async (code: string, customerName?: string, options?: { remember?: boolean }) => {
      const cleanCode = sanitizeAccessInput(code).toUpperCase().replace(/\s+/g, '');
      const shouldRemember = options?.remember ?? rememberKey;
      const next = await activateAccessCode(cleanCode, customerName);
      try {
        window.localStorage.setItem('bwj_remember_login_key', shouldRemember ? 'true' : 'false');
        if (shouldRemember && next.role !== 'ADMIN') {
          window.localStorage.setItem('bwj_saved_login_key', cleanCode);
        } else {
          window.localStorage.removeItem('bwj_saved_login_key');
        }
        window.localStorage.removeItem('bwj_user_signed_out');
      } catch {
        // ignore
      }
      setRememberKeyState(shouldRemember);
      setSession(next);
      setNowMs(Date.now());
    },
    [rememberKey]
  );

  const enterWithPhone = useCallback(
    async (phone: string, customerName?: string, options?: { remember?: boolean }) => {
      const cleanPhone = sanitizeAccessInput(phone);
      const shouldRemember = options?.remember ?? rememberKey;
      const next = await loginWithPhone(cleanPhone, customerName);
      try {
        window.localStorage.setItem('bwj_remember_login_key', shouldRemember ? 'true' : 'false');
        if (shouldRemember) {
          window.localStorage.setItem('bwj_saved_login_key', cleanPhone);
        } else {
          window.localStorage.removeItem('bwj_saved_login_key');
        }
        window.localStorage.removeItem('bwj_user_signed_out');
      } catch {
        // ignore
      }
      setRememberKeyState(shouldRemember);
      setSession(next);
      setNowMs(Date.now());
    },
    [rememberKey]
  );

  const enterAuto = useCallback(
    async (input: string, customerName?: string, options?: { remember?: boolean }) => {
      const clean = sanitizeAccessInput(input);
      if (looksLikePhoneInput(clean)) {
        await enterWithPhone(clean, customerName, options);
      } else {
        await enterWithCode(clean.toUpperCase().replace(/\s+/g, ''), customerName, options);
      }
    },
    [enterWithCode, enterWithPhone]
  );

  const claimAdmin = useCallback(async (passcode: string) => {
    const next = await claimAdminPasscode(passcode);
    setSession(next);
    setNowMs(Date.now());
  }, []);

  const enterAsAdmin = useCallback(async (passcode: string) => {
    const next = await loginAdminPasscode(passcode);
    setSession(next);
    setNowMs(Date.now());
  }, []);

  const commitSession = useCallback((next: AccessSessionView) => {
    setSession(next);
    setNowMs(Date.now());
  }, []);

  const signOut = useCallback(() => {
    try {
      window.localStorage.setItem('bwj_user_signed_out', 'true');
    } catch {
      // ignore
    }
    setSession(null);
    void logoutSession();
  }, []);

  return (
    <AccessContext.Provider
      value={{
        session,
        isBootstrapping,
        autoKeyError,
        clearAutoKeyError,
        systemConfig: session?.systemConfig ?? null,
        shareUrl,
        apkDownloadUrl: session?.systemConfig?.apkDownloadUrl ?? bootstrapApkUrl,
        iosInstallUrl: session?.systemConfig?.iosInstallUrl ?? bootstrapIosUrl,
        accessState,
        hasAppUpdate,
        latestAppVersion: session?.systemConfig?.appVersion || 'ล่าสุด',
        applyAppUpdate,
        rememberKey,
        setRememberKey,
        forgetSavedKey,
        enterWithCode,
        enterWithPhone,
        enterAuto,
        claimAdmin,
        enterAsAdmin,
        commitSession,
        refreshSession,
        signOut,
      }}
    >
      {children}
    </AccessContext.Provider>
  );
};

export function useAccess(): AccessContextValue {
  const ctx = useContext(AccessContext);
  if (!ctx) {
    throw new Error('useAccess must be used inside AccessProvider');
  }
  return ctx;
}
