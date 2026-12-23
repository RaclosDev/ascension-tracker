import { useEffect } from 'react';
import type { Loader } from '../utils/lazyWithRetry';

const DELAY_MS = 1_200;

/**
 * The code of what opens from this screen, fetched one by one once it is calm. Not loaded, React shows
 * the waiting blocks for about 300 ms even when the code takes ten. `loaders` is a constant.
 */
export function useWarmCode(loaders: readonly Loader<unknown>[]) {
  useEffect(() => {
    const net = (navigator as { connection?: { saveData?: boolean } }).connection;
    if (import.meta.env.MODE === 'test' || net?.saveData) return;
    let left = false;
    const warm = async () => {
      for (const load of loaders) {
        await new Promise<void>((next) => {
          if ('requestIdleCallback' in window) window.requestIdleCallback(() => next());
          else setTimeout(next, 200);
        });
        if (left) return;
        if (!load.loaded) await load().catch(() => {});
      }
    };
    const timer = setTimeout(() => void warm(), DELAY_MS);
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [loaders]);
}
