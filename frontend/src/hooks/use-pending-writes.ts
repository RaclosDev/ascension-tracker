import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { flushPendingWrites, usePendingWrites } from '../lib/pendingWrites';

const RETRY_MS = 30_000;

/** Sends what was written down offline: on entering, when the network or the app comes back, and every 30 s. */
export function useSendPendingWrites(token: string | null): void {
  const queryClient = useQueryClient();
  const waiting = usePendingWrites().length > 0;
  useEffect(() => {
    if (!waiting || !token || token === 'offline-session') return;
    const send = () => void flushPendingWrites(queryClient);
    const onVisible = () => {
      if (document.visibilityState === 'visible') send();
    };
    const first = window.setTimeout(send, 1500);
    const timer = window.setInterval(send, RETRY_MS);
    window.addEventListener('online', send);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      window.removeEventListener('online', send);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [waiting, token, queryClient]);
}
