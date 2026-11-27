import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  AccessSessionView,
  DEFAULT_TRIAL_DAYS,
  MS_PER_DAY,
  SystemConfigRecord,
  activateAccessCode,
  claimAdminPasscode,
  fetchAccessBootstrap,
  fetchCurrentAccessSession,
  getAccessToken,
  getShareableAppUrl,
  loginAdminPasscode,
  setAccessToken,
} from '../lib/accessClient';

export interface AccessControlState {
  isAdmin: boolean;
  isExpired: boolean;
  isSuspended: boolean;
  isAccessAllowed: boolean;
  expiresAtMs: number;
  remainingMs: number;
  remainingDays: number;
  remainingHours: number;
  planDays: number;
}

interface AccessContextValue {
  session: AccessSessionView | null;
  systemConfig: SystemConfigRecord | null;
  shareUrl: string;
  accessState: AccessControlState;
  enterWithCode: (code: string, customerName?: string) => Promise<void>;
  claimAdmin: (passcode: string) => Promise<void>;
  enterAsAdmin: (passcode: string) => Promise<void>;
  refreshSession: () => Promise<boolean>;
  signOut: () => void;
}

const AccessContext = createContext<AccessContextValue | null>(null);

export const AccessProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<AccessSessionView | null>(null);
  const [shareUrl, setShareUrl] = useState<string>(() => getShareableAppUrl());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    fetchAccessBootstrap()
      .then((info) => {
        if (info.shareUrl) {
          setShareUrl(getShareableAppUrl(info.shareUrl));
        }
      })
      .catch(() => {
        // Fallback already populated
      });
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const refreshSession = useCallback(async (): Promise<boolean> => {
    if (!getAccessToken()) return false;
    try {
      const next = await fetchCurrentAccessSession();
      setSession(next);
      setNowMs(Date.now());
      return true;
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    if (!session) return;
    const poller = window.setInterval(() => {
      void refreshSession();
    }, 30_000);
    return () => window.clearInterval(poller);
  }, [session, refreshSession]);

  const accessState = useMemo<AccessControlState>(() => {
    const isAdmin = session?.role === 'ADMIN';
    const expiresAtMs = session?.expiresAtMs ?? nowMs + DEFAULT_TRIAL_DAYS * MS_PER_DAY;
    const remainingMs = Math.max(0, expiresAtMs - nowMs);
    const remainingDays = Math.floor(remainingMs / MS_PER_DAY);
    const remainingHours = Math.floor((remainingMs % MS_PER_DAY) / (60 * 60 * 1000));
    const isExpired = Boolean(session) && !isAdmin && remainingMs <= 0;
    const isSuspended = Boolean(session) && !isAdmin && session?.status === 'SUSPENDED';

    return {
      isAdmin,
      isExpired,
      isSuspended,
      isAccessAllowed: Boolean(session) && (isAdmin || (!isExpired && !isSuspended)),
      expiresAtMs,
      remainingMs,
      remainingDays,
      remainingHours,
      planDays: session?.planDays ?? DEFAULT_TRIAL_DAYS,
    };
  }, [session, nowMs]);

  const enterWithCode = useCallback(async (code: string, customerName?: string) => {
    const next = await activateAccessCode(code, customerName);
    setSession(next);
    setNowMs(Date.now());
  }, []);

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

  const signOut = useCallback(() => {
    setAccessToken(null);
    setSession(null);
  }, []);

  return (
    <AccessContext.Provider
      value={{
        session,
        systemConfig: session?.systemConfig ?? null,
        shareUrl,
        accessState,
        enterWithCode,
        claimAdmin,
        enterAsAdmin,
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
