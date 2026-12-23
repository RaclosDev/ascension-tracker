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
const landed = (ids: string[]) => setSending(sending.filter((food) => !ids.includes(food.id)));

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
 * Writes foods down in the diary without making anyone wait: they are there from the tap, with a notice
 * that takes them back. Without a network they wait on this device; the ones refused go away, saying why.
 */
export function logFoods(
  entries: Record<string, unknown>[],
  notice: string,
  /** Reads the diary again: with what was saved, or with nothing once taken back. */
  refresh?: (saved?: FoodLog[]) => unknown,
  ids = entries.map(() => `food:${crypto.randomUUID()}`),
): void {
  const account = getWorkoutAccount();
  let undone = false;
  setSending([...sending, ...entries.map((body, i) => ({ id: ids[i], account, body }))]);

  const requests = Promise.allSettled(
    entries.map((entry, i) => sendOrKeep<FoodLog | undefined>('/nutrition/logs', entry, ids[i])),
  );
  const savedOf = (answers: Awaited<typeof requests>) =>
    answers.flatMap((a) => (a.status === 'fulfilled' && a.value?.data ? [a.value.data] : []));

  const shown = undoNotice(notice, async () => {
    undone = true;
    landed(ids);
    const answers = await requests;
    answers.forEach((a, i) => a.status === 'fulfilled' && !a.value && dropPending(ids[i]));
    const saved = savedOf(answers).filter(({ id }) => id != null);
    if (!saved.length) return;
    try {
      await Promise.all(saved.map(({ id }) => api.delete(`/nutrition/logs/${id}`)));
    } finally {
      refresh?.();
    }
  });

  void requests.then((answers) => {
    if (account !== getWorkoutAccount() || undone) return landed(ids);
    const refused = answers.flatMap((a, i) => (a.status === 'rejected' ? [i] : []));
    const arrived = answers.some((a) => a.status === 'fulfilled' && a.value);
    // What waits here has its own notice; from its row it can be taken out.
    if (!arrived || refused.length) toast.dismiss(shown);
    if (arrived) refresh?.(savedOf(answers));
    landed(ids);
    if (!refused.length) return;
    const { reason } = answers[refused[0]] as PromiseRejectedResult;
    retryNotice(
      entries.length === 1
        ? apiErrorMessage(reason, 'No se ha podido guardar el alimento')
        : `No se han podido guardar ${refused.length} de ${entries.length} alimentos`,
      () =>
        logFoods(
          refused.map((i) => entries[i]),
          notice,
          refresh,
          refused.map((i) => ids[i]),
        ),
    );
  });
}

export const logFood = (
  entry: Record<string, unknown>,
  notice: string,
  refresh?: (saved?: FoodLog[]) => unknown,
) => logFoods([entry], notice, refresh);
