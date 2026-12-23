import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { AccessProvider } from './components/AccessProvider.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

function isNativeCapacitorRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const proto = window.location.protocol;
  const win = window as Window & {
    Capacitor?: { isNativePlatform?: () => boolean };
    BwjNativeBle?: unknown;
  };
  return (
    proto === 'capacitor:' ||
    proto === 'ionic:' ||
    proto === 'file:' ||
    Boolean(win.BwjNativeBle) ||
    Boolean(win.Capacitor?.isNativePlatform?.())
  );
}

// Guard Service Worker: skip in native Capacitor WebViews and avoid first-load reload loops
if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  if (isNativeCapacitorRuntime() || import.meta.env.DEV) {
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => Promise.all(regs.map((r) => r.unregister())))
      .catch(() => {});
  } else {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let swReloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || swReloading) return;
      swReloading = true;
      window.location.reload();
    });

    try {
      registerSW({
        immediate: false,
        onNeedRefresh() {
          // Wait for explicit user action
        },
        onRegisteredSW(_swUrl, _registration) {
          // Do not poll or force reload automatically
        },
      });
    } catch {
      // Ignore SW registration failure on restricted WebViews
    }
  }
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <ErrorBoundary>
      <AccessProvider>
        <App />
      </AccessProvider>
    </ErrorBoundary>
  );
}
