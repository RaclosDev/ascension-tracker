import { useEffect } from 'react';

/** Nobody has touched the phone for this long: it may go dark as always. */
const IDLE_MS = 10 * 60 * 1000;

/** Keeps the screen on between sets. The browser lets go of it when the app is hidden. */
export function useScreenAwake(on: boolean): void {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let asking = false;
    let over = false;
    let idle: number | undefined;
    const release = () => {
      void lock?.release().catch(() => {});
      lock = null;
    };
    const awake = async () => {
      window.clearTimeout(idle);
      idle = window.setTimeout(release, IDLE_MS);
      if (asking || (lock && !lock.released) || document.visibilityState !== 'visible') return;
      asking = true;
      try {
        const got = await navigator.wakeLock.request('screen');
        if (over) void got.release().catch(() => {});
        else lock = got;
      } catch {
        // Low battery or not allowed: the screen goes off as always.
      } finally {
        asking = false;
      }
    };
    void awake();
    document.addEventListener('visibilitychange', awake);
    document.addEventListener('pointerdown', awake);
    return () => {
      over = true;
      window.clearTimeout(idle);
      document.removeEventListener('visibilitychange', awake);
      document.removeEventListener('pointerdown', awake);
      release();
    };
  }, [on]);
}
