import { useCallback, useEffect, useRef, useState } from 'react';

export const UPDATE_CHECK_THROTTLE_MS = 30_000;
const PERIODIC_CHECK_INTERVAL_MS = 60_000;
const CONTROLLER_CHANGE_FALLBACK_MS = 1_500;

export interface AppUpdateState {
  hasUpdate: boolean;
  updating: boolean;
  applyUpdate: () => Promise<void>;
  dismissUpdate: () => void;
}

export function getCurrentAppVersion(): string {
  if (typeof __APP_VERSION__ !== 'undefined' && __APP_VERSION__) {
    return __APP_VERSION__;
  }
  if (typeof __APP_BUILD_ID__ !== 'undefined' && __APP_BUILD_ID__) {
    return __APP_BUILD_ID__;
  }
  return 'dev';
}

export function extractServerVersion(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const record = data as { version?: unknown; buildId?: unknown };
  if (typeof record.version === 'string' && record.version.trim()) {
    return record.version.trim();
  }
  if (typeof record.buildId === 'string' && record.buildId.trim()) {
    return record.buildId.trim();
  }
  return '';
}

export function isNewVersionAvailable(
  serverVersion: string,
  currentVersion: string = getCurrentAppVersion()
): boolean {
  const cleanServer = serverVersion.trim();
  const cleanCurrent = currentVersion.trim();
  return Boolean(cleanServer && cleanCurrent && cleanServer !== cleanCurrent);
}

export async function registerAppServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    return await navigator.serviceWorker.register('/sw.js', {
      scope: '/',
      updateViaCache: 'none',
    });
  } catch {
    return null;
  }
}

async function clearAllCacheStorage(): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const keys = await window.caches.keys();
    await Promise.all(keys.map((key) => window.caches.delete(key)));
  } catch {
    // Proceed cleanly even if Cache Storage is unavailable
  }
}

export function useAppUpdate(): AppUpdateState {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [updating, setUpdating] = useState(false);

  const lastCheckAtRef = useRef<number>(0);
  const detectedVersionRef = useRef<string | null>(null);
  const inFlightRef = useRef<boolean>(false);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const watchedRegRef = useRef<ServiceWorkerRegistration | null>(null);

  const attachRegistrationListeners = useCallback(
    (reg: ServiceWorkerRegistration): (() => void) | undefined => {
      registrationRef.current = reg;

      if (reg.waiting && navigator.serviceWorker.controller) {
        setUpdateAvailable(true);
      }

      if (watchedRegRef.current === reg) {
        return undefined;
      }
      watchedRegRef.current = reg;

      const handleUpdateFound = () => {
        const installing = reg.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (
            installing.state === 'installed' &&
            navigator.serviceWorker.controller
          ) {
            setUpdateAvailable(true);
            setDismissed(false);
          }
        });
      };

      reg.addEventListener('updatefound', handleUpdateFound);
      return () => {
        reg.removeEventListener('updatefound', handleUpdateFound);
        if (watchedRegRef.current === reg) {
          watchedRegRef.current = null;
        }
      };
    },
    []
  );

  const checkForUpdates = useCallback(async () => {
    const now = Date.now();
    if (
      inFlightRef.current ||
      now - lastCheckAtRef.current < UPDATE_CHECK_THROTTLE_MS
    ) {
      return;
    }

    lastCheckAtRef.current = now;
    inFlightRef.current = true;

    try {
      if ('serviceWorker' in navigator) {
        try {
          const reg =
            registrationRef.current ?? (await registerAppServiceWorker());
          if (reg) {
            attachRegistrationListeners(reg);
            await reg.update().catch(() => {});
            if (reg.waiting && navigator.serviceWorker.controller) {
              setUpdateAvailable(true);
            }
          }
        } catch {
          // Ignore service worker update errors
        }
      }

      const response = await fetch(`/version.json?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });

      if (response.ok) {
        const contentType = response.headers.get('content-type') ?? '';
        if (contentType.includes('application/json')) {
          const data: unknown = await response.json();
          const serverVersion = extractServerVersion(data);
          if (isNewVersionAvailable(serverVersion)) {
            setUpdateAvailable(true);
            if (detectedVersionRef.current !== serverVersion) {
              detectedVersionRef.current = serverVersion;
              setDismissed(false);
            }
          }
        }
      }
    } catch {
      // Ignore transient offline / network errors
    } finally {
      inFlightRef.current = false;
    }
  }, [attachRegistrationListeners]);

  useEffect(() => {
    let mounted = true;
    let cleanupSwListener: (() => void) | undefined;

    registerAppServiceWorker().then((reg) => {
      if (!mounted || !reg) return;
      cleanupSwListener = attachRegistrationListeners(reg);
    });

    // Check immediately when the app launches
    void checkForUpdates();

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void checkForUpdates();
      }
    }, PERIODIC_CHECK_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void checkForUpdates();
      }
    };
    const handlePageShow = () => {
      void checkForUpdates();
    };
    const handleFocus = () => {
      void checkForUpdates();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pageshow', handlePageShow);
    window.addEventListener('focus', handleFocus);

    return () => {
      mounted = false;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pageshow', handlePageShow);
      window.removeEventListener('focus', handleFocus);
      cleanupSwListener?.();
    };
  }, [attachRegistrationListeners, checkForUpdates]);

  const applyUpdate = useCallback(async () => {
    if (updating) return;
    setUpdating(true);

    let reloaded = false;
    const triggerReload = () => {
      if (reloaded) return;
      reloaded = true;
      window.location.reload();
    };

    try {
      let waitingWorker: ServiceWorker | null = null;
      if ('serviceWorker' in navigator) {
        const reg =
          registrationRef.current ??
          (await navigator.serviceWorker.getRegistration('/')) ??
          (await navigator.serviceWorker.getRegistration());

        if (reg) {
          registrationRef.current = reg;
          waitingWorker = reg.waiting;
        }
      }

      if (waitingWorker && 'serviceWorker' in navigator) {
        const waitForControllerChange = new Promise<void>((resolve) => {
          let settled = false;
          let fallbackTimer: number | undefined;

          const finish = () => {
            if (settled) return;
            settled = true;
            if (fallbackTimer !== undefined) {
              window.clearTimeout(fallbackTimer);
            }
            navigator.serviceWorker.removeEventListener(
              'controllerchange',
              finish
            );
            resolve();
          };

          fallbackTimer = window.setTimeout(
            finish,
            CONTROLLER_CHANGE_FALLBACK_MS
          );
          navigator.serviceWorker.addEventListener('controllerchange', finish, {
            once: true,
          });
        });

        waitingWorker.postMessage({ type: 'SKIP_WAITING' });
        await clearAllCacheStorage();
        await waitForControllerChange;
        triggerReload();
        return;
      }

      await clearAllCacheStorage();
    } catch {
      // Proceed cleanly to forced reload
    }

    triggerReload();
  }, [updating]);

  const dismissUpdate = useCallback(() => {
    setDismissed(true);
  }, []);

  return {
    hasUpdate: updateAvailable && !dismissed,
    updating,
    applyUpdate,
    dismissUpdate,
  };
}
