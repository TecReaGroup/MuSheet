import { Capacitor } from '@capacitor/core';
import { toast } from 'sonner';
import { defineText, readText } from '@/shared/i18n/text';
import { log, serializeError } from '@/shared/lib/logger';

const SERVICE_WORKER_URL = '/sw.js';
// Must match service-worker.js.
const SKIP_WAITING_MESSAGE = 'skip-waiting';

const UPDATE_TEXT = defineText({
  'zh-CN': { updateReady: '新版本已就绪', reload: '刷新' },
  en: { updateReady: 'A new version is ready', reload: 'Reload' },
});

let isReloadRequested = false;

// Waits for the user instead of reloading on its own, so an update never interrupts reading mid-performance.
function promptUpdate(waiting: ServiceWorker) {
  const text = readText(UPDATE_TEXT);
  log('info', 'Pwa', 'New version waiting');
  toast(text.updateReady, {
    duration: Infinity,
    action: {
      label: text.reload,
      onClick: () => {
        isReloadRequested = true;
        waiting.postMessage(SKIP_WAITING_MESSAGE);
      },
    },
  });
}

function watchForUpdate(registration: ServiceWorkerRegistration) {
  if (registration.waiting && navigator.serviceWorker.controller) promptUpdate(registration.waiting);
  registration.addEventListener('updatefound', () => {
    const installing = registration.installing;
    installing?.addEventListener('statechange', () => {
      // Without a controller this is the first install, which needs no prompt.
      if (installing.state === 'installed' && navigator.serviceWorker.controller) promptUpdate(installing);
    });
  });
  // Tablets keep the app open for days; check again whenever it comes back to the foreground.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') registration.update().catch(() => undefined);
  });
}

/** Production only: dev serves unbundled modules that must never be cached. */
export function registerServiceWorker() {
  if (!import.meta.env.PROD) return;
  // The Android app ships its pages in the APK; a worker would take over navigations and serve the server's build instead.
  if (Capacitor.isNativePlatform()) return;
  // Service workers need HTTPS (or localhost); over plain LAN HTTP the app still works, just without an offline shell.
  if (!('serviceWorker' in navigator)) {
    log('info', 'Pwa', 'Service worker unavailable in this context', { isSecureContext: window.isSecureContext });
    return;
  }
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (isReloadRequested) window.location.reload();
  });
  navigator.serviceWorker.register(SERVICE_WORKER_URL)
    .then(registration => {
      log('info', 'Pwa', 'Service worker registered');
      watchForUpdate(registration);
    })
    .catch(error => log('warn', 'Pwa', 'Service worker registration failed', serializeError(error)));
}
