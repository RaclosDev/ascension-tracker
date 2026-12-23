import { useMemo, useSyncExternalStore } from 'react';
import toast from 'react-hot-toast';
import api from '../../api/client';
import type { FoodLog } from '../../types/api';
import { apiErrorMessage } from '../coach/api';
import { dropPending, sendOrKeep, usePendingWrites } from '../pendingWrites';
import { retryNotice, undoNotice } from '../undoNotice';
import { getWorkoutAccount } from '../workout/accountIdentity';

/** A food on its way to the server: shown and counted from the tap, before there is an answer. */
interface SendingFood {
  /** Its `Idempotency-Key`: the same in every try, so it is never written down twice. */
  id: string;
  account: string | null;
  body: Record<string, unknown>;
}

// Only in memory: what has to outlive the page waits in `pendingWrites`.
let sending: SendingFood[] = [];
const listeners = new Set<() => void>();
const setSending = (next: SendingFood[]) => {
  sending = next;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const landed = (id: string) => setSending(sending.filter((food) => food.id !== id));

/** What was eaten that day and the server has not confirmed: on its way, or waiting for a network. */
export function useUnconfirmedFood(date: string): FoodLog[] {
  const waiting = usePendingWrites();
  const onTheWay = useSyncExternalStore(subscribe, () => sending);
  const account = getWorkoutAccount();
  return useMemo(() => {
    const kept = waiting.filter(({ url }) => url === '/nutrition/logs');
    const moving = onTheWay.filter(
      (food) => food.account === account && !kept.some(({ id }) => id === food.id),
    );
    const row = ({ id, body }: { id: string; body: Record<string, unknown> }, isSending: boolean) =>
      ({ ...body, pending: id, sending: isSending }) as unknown as FoodLog;
    return [
      ...kept.map((food) => row(food, false)),
      ...moving.map((food) => row(food, true)),
    ].filter((log) => log.date === date);
  }, [waiting, onTheWay, account, date]);
}

/**
 * Writes a food down in the diary without making anyone wait: it is there from the tap, with a notice
 * that takes it back. Without a network it waits on this device; refused, it goes away and says why.
 */
export function logFood(
  entry: Record<string, unknown>,
  notice: string,
  /** Reads the diary again: with what was saved, or with nothing once taken back. */
  refresh?: (saved?: FoodLog) => unknown,
  id = `food:${crypto.randomUUID()}`,
): void {
  const account = getWorkoutAccount();
  const sameAccount = () => account === getWorkoutAccount();
  let undone = false;
  setSending([...sending, { id, account, body: entry }]);

  const request = sendOrKeep<FoodLog | undefined>('/nutrition/logs', entry, id);
  const shown = undoNotice(notice, async () => {
    undone = true;
    landed(id);
    const answer = await request.catch(() => undefined);
    if (answer === null) dropPending(id);
    if (answer?.data?.id == null) return;
    try {
      await api.delete(`/nutrition/logs/${answer.data.id}`);
    } finally {
      refresh?.();
    }
  });

  void request.then(
    (answer) => {
      if (!sameAccount() || undone) return landed(id);
      if (answer) refresh?.(answer.data);
      // It waits here now, with its own notice; from its row it can be taken out.
      else toast.dismiss(shown);
      landed(id);
    },
    (error: unknown) => {
      landed(id);
      if (!sameAccount() || undone) return;
      toast.dismiss(shown);
      retryNotice(apiErrorMessage(error, 'No se ha podido guardar el alimento'), () =>
        logFood(entry, notice, refresh, id),
      );
    },
  );
}
