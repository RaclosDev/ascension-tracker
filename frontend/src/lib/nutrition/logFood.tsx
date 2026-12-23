import { useMemo, useSyncExternalStore } from 'react';
import toast from 'react-hot-toast';
import type { QueryClient } from '@tanstack/react-query';
import type { FoodLog } from '../../types/api';
import { apiErrorMessage } from '../coach/api';
import { sendOrKeep, takeBack, useAllPendingWrites, usePendingWrites } from '../pendingWrites';
import { retryNotice, undoNotice } from '../undoNotice';
import { getWorkoutAccount } from '../workout/accountIdentity';
import { foodConfirmed } from './invalidateDiary';

/** A food on its way to the server: shown and counted from the tap, before there is an answer. */
interface SendingFood {
  /** Its `Idempotency-Key`: the same in every try, so it is never written down twice. */
  id: string;
  account: string | null;
  body: Record<string, unknown>;
}

// Only to tell what is moving from what waits: `pendingWrites` keeps both, whatever happens to the page.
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

type Keyed = Pick<FoodLog, 'clientKey'>;
const NOTHING: Keyed[] = [];

/**
 * What was eaten that day and the server has not confirmed: on its way, or waiting for a network. Without
 * what is already among the saved: its answer was lost, not the food.
 */
export function useUnconfirmedFood(date: string, saved: Keyed[] = NOTHING): FoodLog[] {
  const waiting = usePendingWrites();
  const onTheWay = useSyncExternalStore(subscribe, () => sending);
  const account = getWorkoutAccount();
  return useMemo(() => {
    const moving = onTheWay.filter((food) => food.account === account);
    const kept = waiting.filter(
      ({ id, url }) => url === '/nutrition/logs' && !moving.some((food) => food.id === id),
    );
    const row = ({ id, body }: { id: string; body: Record<string, unknown> }, isSending: boolean) =>
      ({ ...body, pending: id, sending: isSending }) as unknown as FoodLog;
    return [
      ...kept.map((food) => row(food, false)),
      ...moving.map((food) => row(food, true)),
    ].filter((log) => log.date === date && !saved.some((s) => s.clientKey === log.pending));
  }, [waiting, onTheWay, account, date, saved]);
}

/** The changes and the deletion of a food are one after another, and only the last one waits. */
export const changeKey = (id: number | string) => `food-log:${id}`;

/** The saved ones as they were left here: with the changes, and without the deletions, still to arrive. */
export function useSavedFood<T extends Pick<FoodLog, 'id' | 'clientKey'>>(
  saved: T[] | undefined,
): T[] | undefined {
  const writes = useAllPendingWrites();
  return useMemo(() => {
    let touched = false;
    const now = saved?.flatMap((log) => {
      const change =
        writes.find(({ id }) => id === changeKey(log.id!)) ??
        writes.find(({ id, undone }) => undone && id === log.clientKey);
      if (!change) return [log];
      touched = true;
      return change.method === 'put' ? [{ ...log, ...change.body }] : [];
    });
    return touched ? now : saved;
  }, [writes, saved]);
}

/** Null when it stays here until there is a network. */
export const changeFood = (queryClient: QueryClient, food: FoodLog) =>
  sendOrKeep(`/nutrition/logs/${food.id}`, { ...food }, changeKey(food.id!), {
    method: 'put',
    confirmed: () => foodConfirmed(queryClient, food, food),
  });

export const deleteFood = (
  { id, date }: { id: number | string; date: string },
  confirmed: () => unknown,
) =>
  sendOrKeep(`/nutrition/logs/${id}`, { id, date }, changeKey(id), {
    method: 'delete',
    confirmed,
  });

/**
 * Writes foods down in the diary without making anyone wait: they are there from the tap, with a notice
 * that takes them back. Without a network they wait on this device; the ones refused go away, saying why.
 */
export function logFoods(
  entries: Record<string, unknown>[],
  notice: string,
  /** Reads the diary again: with what was saved, or without what was taken back. */
  refresh?: (saved?: FoodLog[], gone?: FoodLog) => unknown,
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
    // Before knowing how it went: without an answer, `pendingWrites` finds out and deletes it.
    ids.forEach(takeBack);
    landed(ids);
    const answers = await requests;
    const saved = savedOf(answers).filter(({ id }) => id != null);
    await Promise.all(
      saved.map((food) => deleteFood({ id: food.id!, date: food.date }, () => refresh?.([], food))),
    );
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
  refresh?: (saved?: FoodLog[], gone?: FoodLog) => unknown,
) => logFoods([entry], notice, refresh);
