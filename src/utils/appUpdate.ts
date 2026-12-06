import { useCallback, useEffect, useRef, useState } from 'react';

const UPDATE_CHECK_INTERVAL_MS = 60_000;
const MIN_CHECK_GAP_MS = 5_000;

export interface AppUpdateState {
  hasUpdate: boolean;
  updating: boolean;
  applyUpdate: () => Promise<void>;
  dismissUpdate: () => void;
}

export function useAppUpdate(): AppUpdateState {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [updating, setUpdating] = useState(false);

  const lastCheckAtRef = useRef<number>(0);
  const detectedBuildIdRef = useRef<string | null>(null);
  const inFlightRef = useRef<boolean>(false);

  const checkForUpdate = useCallback(async (force = false) => {
    const now = Date.now();
    if (!force && now - lastCheckAtRef.current < MIN_CHECK_GAP_MS) {
      return;
    }
    if (inFlightRef.current) return;

    lastCheckAtRef.current = now;
    inFlightRef.current = true;

    try {
      const response = await fetch(`/version.json?t=${now}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });

      if (response.ok) {
        const contentType = response.headers.get('content-type') ?? '';
        if (contentType.includes('application/json')) {
          const data = (await response.json()) as { buildId?: unknown };
          const remoteBuildId =
            typeof data.buildId === 'string' ? data.buildId.trim() : '';

          if (remoteBuildId && remoteBuildId !== __APP_BUILD_ID__) {
            setUpdateAvailable(true);
            if (detectedBuildIdRef.current !== remoteBuildId) {
              detectedBuildIdRef.current = remoteBuildId;
              setDismissed(false);
            }
          }
        }
      }
    } catch {
      // Ignore transient network errors when offline
    } finally {
      inFlightRef.current = false;
    }

    if ('serviceWorker' in navigator) {
      try {
        const reg =
          (await navigator.serviceWorker.getRegistration('/')) ??
          (await navigator.serviceWorker.getRegistration());
        if (reg) {
          if (reg.waiting && navigator.serviceWorker.controller) {
            setUpdateAvailable(true);
          }
          await reg.update().catch(() => {});
        }
      } catch {
        // Ignore service worker update check errors
      }
    }
  }, []);

  useEffect(() => {
    let cleanupSwListener: (() => void) | undefined;

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistration()
        .then((reg) => {
          if (!reg) return;
          if (reg.waiting && navigator.serviceWorker.controller) {
            setUpdateAvailable(true);
          }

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
          cleanupSwListener = () =>
            reg.removeEventListener('updatefound', handleUpdateFound);
        })
        .catch(() => {});
    }

    const initialTimer = window.setTimeout(() => {
      void checkForUpdate(true);
    }, 1_500);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void checkForUpdate();
      }
    }, UPDATE_CHECK_INTERVAL_MS);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkForUpdate();
      }
    };
    const handleFocus = () => {
      void checkForUpdate();
    };
    const handleOnline = () => {
      void checkForUpdate(true);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
      cleanupSwListener?.();
    };
  }, [checkForUpdate]);

  const applyUpdate = useCallback(async () => {
    if (updating) return;
    setUpdating(true);

    try {
      if ('serviceWorker' in navigator) {
        const reg =
          (await navigator.serviceWorker.getRegistration('/')) ??
          (await navigator.serviceWorker.getRegistration());
        if (reg) {
          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          }
          await reg.update().catch(() => {});
        }
      }

      if ('caches' in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((key) => window.caches.delete(key)));
      }
    } catch {
      // Proceed to reload even if cache cleanup fails
    }

    window.location.reload();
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
