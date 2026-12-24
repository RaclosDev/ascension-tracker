import { useMemo, useSyncExternalStore } from 'react';
import toast from 'react-hot-toast';
import type { QueryClient } from '@tanstack/react-query';
import type { FoodLog } from '../../types/api';
import { apiErrorMessage } from '../coach/api';
import {
  bringBack,
  changeKey,
  forget,
  pendingNow,
  sendOrKeep,
  takeBack,
  type PendingWrite,
  useAllPendingWrites,
  usePendingWrites,
} from '../pendingWrites';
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
    const row = (
      { id, body, change }: Pick<PendingWrite, 'id' | 'body' | 'change'>,
      isSending: boolean,
    ) => ({ ...body, ...change, pending: id, sending: isSending }) as unknown as FoodLog;
    return [
      ...kept.map((food) => row(food, false)),
      ...moving.map((food) => row(food, true)),
    ].filter((log) => log.date === date && !saved.some((s) => s.clientKey === log.pending));
  }, [waiting, onTheWay, account, date, saved]);
}

type Saved = Pick<FoodLog, 'id' | 'clientKey'>;

/** The saved ones as they were left here: with the changes, and without the deletions, still to arrive. */
export function asLeftHere<T extends Saved>(saved: T[], writes = pendingNow()): T[] {
  let touched = false;
  const now = saved.flatMap((log) => {
    const change =
      writes.find(({ id }) => id === changeKey(log.id!)) ??
      writes.find((item) => (item.undone || item.change) && item.id === log.clientKey);
    if (!change) return [log];
    touched = true;
    const left = change.method === 'put' ? change.body : change.undone ? null : change.change;
    return left ? [{ ...log, ...left }] : [];
  });
  return touched ? now : saved;
}

export function useSavedFood<T extends Saved>(saved: T[] | undefined): T[] | undefined {
  const writes = useAllPendingWrites();
  return useMemo(() => saved && asLeftHere(saved, writes), [writes, saved]);
}

/** Null when it stays here until there is a network. */
export const changeFood = (queryClient: QueryClient, food: FoodLog) => {
  // Saved, it is known: a correction still waiting under its key is older than this one.
  if (food.clientKey) forget(food.clientKey);
  return sendOrKeep(`/nutrition/logs/${food.id}`, { ...food }, changeKey(food.id!), {
    method: 'put',
    confirmed: () => foodConfirmed(queryClient, food, food),
  });
};

export const deleteFood = (
  { id, date, clientKey }: { id: number | string; date: string; clientKey?: string | null },
  confirmed: () => unknown,
) => {
  if (clientKey) {
    forget(clientKey);
    landed([clientKey]);
  }
  return sendOrKeep(`/nutrition/logs/${id}`, { id, date }, changeKey(id), {
    method: 'delete',
    confirmed,
  });
};

/**
 * Writes foods down in the diary without making anyone wait: they are there from the tap, with a notice
 * that takes them back, the same as the answer of this. Without a network they wait on this device; the ones refused go away, saying why.
 */
export function logFoods(
  entries: Record<string, unknown>[],
  notice: string,
  /** Reads the diary again: with what was saved, or without what was taken back. */
  refresh?: (saved?: FoodLog[], gone?: FoodLog) => unknown,
  ids = entries.map(() => `food:${crypto.randomUUID()}`),
  /** The day could not be read: what its meal turns out to have already is not sent. */
  unlessThere = false,
): () => Promise<unknown> {
  const account = getWorkoutAccount();
  let undone = false;
  setSending([...sending, ...entries.map((body, i) => ({ id: ids[i], account, body }))]);

  const saved: FoodLog[] = [];
  const requests = Promise.allSettled(
    entries.map(async (entry, i) => {
      const sent = await sendOrKeep<FoodLog | undefined>('/nutrition/logs', entry, ids[i], {
        unlessThere: unlessThere ? ids : undefined,
      });
      if (sent?.data) saved.push(sent.data);
      return !!sent;
    }),
  );

  // All of it at once, so that closing the app does not leave half: what has no answer yet is deleted
  // when it gets there, by `pendingWrites`.
  const undo = () => {
    undone = true;
    ids.forEach(takeBack);
    landed(ids);
    return Promise.all(
      saved.flatMap(({ id, date }) =>
        id == null ? [] : [deleteFood({ id, date }, () => refresh?.([], { id, date } as FoodLog))],
      ),
    );
  };
  const shown = undoNotice(notice, undo);

  void requests.then((answers) => {
    if (account !== getWorkoutAccount()) return landed(ids);
    if (undone) return refresh?.();
    const refused = answers.flatMap((a, i) => (a.status === 'rejected' ? [i] : []));
    // What waits here has its own notice; from its row it can be taken out.
    if (!answers.every((a) => a.status === 'fulfilled' && a.value)) toast.dismiss(shown);
    if (saved.length || answers.some((a) => a.status === 'fulfilled' && a.value)) refresh?.(saved);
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
          unlessThere,
        ),
    );
  });
  return undo;
}

export const logFood = (
  entry: Record<string, unknown>,
  notice: string,
  refresh?: (saved?: FoodLog[], gone?: FoodLog) => unknown,
) => logFoods([entry], notice, refresh);

/** Writes down again a food taken out of the diary, as it was. */
export const logAgain = (log: FoodLog, refresh?: Parameters<typeof logFood>[2]) =>
  logFood(
    {
      date: log.date,
      mealIndex: log.mealIndex,
      mealKey: log.mealKey,
      mealName: log.mealName,
      mealIcon: log.mealIcon,
      product: log.product,
      quantity: log.quantity,
      kcal: log.kcal,
      protein: log.protein,
      carbs: log.carbs,
      fat: log.fat,
      portionsJson: log.portionsJson || null,
    },
    'Alimento restaurado',
    refresh,
  );

/** Takes out a food that still waits. If it gets there and is deleted before «Deshacer», it is written down again. */
export function takeOut(log: FoodLog, refresh?: Parameters<typeof logFood>[2]) {
  takeBack(log.pending!);
  undoNotice('Alimento quitado', async () => {
    if (!bringBack(log.pending!)) logAgain(log, refresh);
  });
}
