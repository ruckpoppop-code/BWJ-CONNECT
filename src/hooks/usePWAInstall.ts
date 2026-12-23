import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const HIDE_SIGNATURE_STORAGE_KEY = 'bwj_hide_signature_mode_v1';
const HIDE_SIGNATURE_EVENT = 'bwj-hide-signature-change';

export function getHideSignatureMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(HIDE_SIGNATURE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setHideSignatureModeStored(next: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(HIDE_SIGNATURE_STORAGE_KEY, next ? '1' : '0');
  } catch {
    // ignore storage failures
  }
  window.dispatchEvent(new Event(HIDE_SIGNATURE_EVENT));
}

export function useHideSignatureMode(): [boolean, (next: boolean) => void] {
  const [hidden, setHidden] = useState<boolean>(getHideSignatureMode);

  useEffect(() => {
    const sync = () => setHidden(getHideSignatureMode());
    window.addEventListener(HIDE_SIGNATURE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(HIDE_SIGNATURE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const update = useCallback((next: boolean) => {
    setHideSignatureModeStored(next);
    setHidden(next);
  }, []);

  return [hidden, update];
}

function detectEnvironment() {
  if (typeof window === 'undefined') {
    return {
      isStandalone: false,
      isIOS: false,
      isSafari: false,
      isAndroid: false,
      isDesktop: true,
      isWindows: false,
      isMac: false,
      isEdge: false,
      isChrome: false,
      isInAppBrowser: false,
      isInIframe: false,
      chromeIntentUrl: null as string | null,
    };
  }

  const ua = window.navigator.userAgent.toLowerCase();
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: window-controls-overlay)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true ||
    Boolean((window as unknown as { Capacitor?: unknown }).Capacitor);

  const isIPadOS =
    /macintosh/.test(ua) &&
    typeof navigator !== 'undefined' &&
    navigator.maxTouchPoints > 1;
  const isIOS = /iphone|ipad|ipod/.test(ua) || isIPadOS;
  const isAndroid = /android/.test(ua);
  const isDesktop = !isIOS && !isAndroid;
  const isWindows = /windows|win32|win64/.test(ua);
  const isMac = /macintosh|mac os x/.test(ua) && !isIOS;
  const isInAppBrowser =
    /\bline\/|\bfban|\bfbav|\bmessenger|\binstagram|\bmicromessenger|\bmusical_ly|\bbytedancewebview/.test(
      ua
    );
  const isEdge = /\bedg(?:e|a|ios)?\//.test(ua);
  const isChrome =
    !isInAppBrowser &&
    !isEdge &&
    !/opr\/|opera/.test(ua) &&
    /chrome|crios/.test(ua);
  const isSafari =
    !isInAppBrowser &&
    /safari/.test(ua) &&
    !/chrome|crios|fxios|edgios|edg|opr|opera|android/.test(ua);

  let isInIframe = false;
  try {
    isInIframe = window.self !== window.top;
  } catch {
    isInIframe = true;
  }

  let chromeIntentUrl: string | null = null;
  if (isAndroid && window.location.protocol === 'https:') {
    const target = `${window.location.host}${window.location.pathname}${window.location.search}`;
    chromeIntentUrl = `intent://${target}#Intent;scheme=https;package=com.android.chrome;end`;
  }

  return {
    isStandalone,
    isIOS,
    isSafari,
    isAndroid,
    isDesktop,
    isWindows,
    isMac,
    isEdge,
    isChrome,
    isInAppBrowser,
    isInIframe,
    chromeIntentUrl,
  };
}

export function usePWAInstall() {
  const initial = detectEnvironment();
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(initial.isStandalone);
  const [isIOS, setIsIOS] = useState<boolean>(initial.isIOS);
  const [isSafari, setIsSafari] = useState<boolean>(initial.isSafari);
  const [isAndroid, setIsAndroid] = useState<boolean>(initial.isAndroid);
  const [isDesktop, setIsDesktop] = useState<boolean>(initial.isDesktop);
  const [isWindows, setIsWindows] = useState<boolean>(initial.isWindows);
  const [isMac, setIsMac] = useState<boolean>(initial.isMac);
  const [isEdge, setIsEdge] = useState<boolean>(initial.isEdge);
  const [isChrome, setIsChrome] = useState<boolean>(initial.isChrome);
  const [isInAppBrowser, setIsInAppBrowser] = useState<boolean>(initial.isInAppBrowser);
  const [isInIframe, setIsInIframe] = useState<boolean>(initial.isInIframe);
  const [chromeIntentUrl, setChromeIntentUrl] = useState<string | null>(initial.chromeIntentUrl);

  useEffect(() => {
    const media = window.matchMedia('(display-mode: standalone)');
    const syncEnv = () => {
      const env = detectEnvironment();
      setIsInstalled(env.isStandalone);
      setIsIOS(env.isIOS);
      setIsSafari(env.isSafari);
      setIsAndroid(env.isAndroid);
      setIsDesktop(env.isDesktop);
      setIsWindows(env.isWindows);
      setIsMac(env.isMac);
      setIsEdge(env.isEdge);
      setIsChrome(env.isChrome);
      setIsInAppBrowser(env.isInAppBrowser);
      setIsInIframe(env.isInIframe);
      setChromeIntentUrl(env.chromeIntentUrl);
    };

    syncEnv();

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    media.addEventListener?.('change', syncEnv);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      media.removeEventListener?.('change', syncEnv);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: !!deferredPrompt,
    isInstalled,
    isIOS,
    isSafari,
    isAndroid,
    isDesktop,
    isWindows,
    isMac,
    isEdge,
    isChrome,
    isInAppBrowser,
    isInIframe,
    chromeIntentUrl,
    install,
  };
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}
