import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useWorkoutStore } from '@/lib/workout/store';
import { flushWorkoutOutbox } from '@/lib/workout/outbox';

const RETRY_MS = 30_000;

/** Sends what was finished offline: on entering, when the network or the app comes back, and every 30 s. */
export function useWorkoutOutbox(token: string | null): void {
  const queryClient = useQueryClient();
  const waiting = useWorkoutStore(
    (s) => s.pendingExercises.length > 0 || s.outbox.some((item) => !item.refused),
  );
  useEffect(() => {
    if (!waiting || !token || token === 'offline-session') return;
    const send = () => void flushWorkoutOutbox(queryClient);
    const onVisible = () => {
      if (document.visibilityState === 'visible') send();
    };
    // Not at once: the save that has just failed for lack of network would be repeated on the spot.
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
