import { useMemo, useSyncExternalStore } from 'react';
import { isAxiosError } from 'axios';
import toast from 'react-hot-toast';
import type { QueryClient } from '@tanstack/react-query';
import { withDayValue } from '../utils/trackingHelpers';
import { apiErrorMessage } from './coach/api';
import { bodyWriter, usePendingWrites } from './pendingWrites';
import { invalidateBodyViews, weeklyMetricQuery, weightsQuery } from './queries';
import { retryNotice, undoNotice } from './undoNotice';
import { getWorkoutAccount } from './workout/accountIdentity';

export type BodyDay = { weight: number | null; steps: number | null };
type Metric = keyof BodyDay;
/** The figure of a day the server has not confirmed; null, one being deleted. */
export interface BodyWrite {
  metric: Metric;
  date: string;
  value: number | null;
}
interface Moving extends BodyWrite {
  id: string;
  account: string | null;
}

// Only in memory: what has to outlive the page waits in `pendingWrites`.
let moving: Moving[] = [];
const listeners = new Set<() => void>();
const setMoving = (next: Moving[]) => {
  moving = next;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
/** One day at a time: the last figure written is the last one to arrive. */
const turns = new Map<string, Promise<unknown>>();

const turnOf = (metric: Metric, date: string) => `${getWorkoutAccount()}:${metric}:${date}`;
const urlOf = (metric: Metric) => (metric === 'weight' ? '/weights' : '/steps');

/** The weights and steps written down and not confirmed: on their way, or waiting for a network. */
export function useBodyWrites(): BodyWrite[] {
  const waiting = usePendingWrites();
  const onTheWay = useSyncExternalStore(subscribe, () => moving);
  const account = getWorkoutAccount();
  return useMemo(() => {
    const mine = onTheWay.filter((item) => item.account === account);
    const kept = waiting.flatMap(({ id, url, body }) => {
      const metric = url === '/weights' ? 'weight' : url === '/steps' ? 'steps' : null;
      return metric && !mine.some((item) => item.id === id)
        ? [{ metric, date: String(body.date), value: Number(body[metric]) } as const]
        : [];
    });
    return [...kept, ...mine];
  }, [waiting, onTheWay, account]);
}

/** Sends one figure after whatever of the same day is still on its way. Answers whether it arrived. */
async function send(
  queryClient: QueryClient,
  metric: Metric,
  date: string,
  value: number | null,
): Promise<boolean> {
  const id = `${urlOf(metric).slice(1)}:${date}`;
  const item: Moving = { id, metric, date, value, account: getWorkoutAccount() };
  const turn = turnOf(metric, date);
  const before = turns.get(turn);
  setMoving([...moving.filter((m) => m.id !== id || m.account !== item.account), item]);
  const mine = () => item.account === getWorkoutAccount();
  const request = (async () => {
    await before?.catch(() => undefined);
    // Never with the session of whoever came in meanwhile.
    if (!mine()) return false;
    if (value !== null)
      return (await bodyWriter.post(urlOf(metric), { date, [metric]: value })) !== null;
    try {
      await bodyWriter.delete(`${urlOf(metric)}/${date}`);
    } catch (error) {
      // Already gone, or the figure being taken back never got there.
      if (!isAxiosError(error) || error.response?.status !== 404) throw error;
    }
    return true;
  })();
  turns.set(turn, request);
  try {
    const arrived = await request;
    if (arrived && mine()) {
      // A read that left before the change would put the old figure back.
      await queryClient.cancelQueries({ queryKey: ['trackingWeeks', metric] });
      queryClient.setQueryData(weeklyMetricQuery(metric).queryKey, (weeks) =>
        withDayValue(weeks, date, value),
      );
      if (metric === 'weight') {
        await queryClient.cancelQueries({ queryKey: weightsQuery.queryKey });
        queryClient.setQueryData(weightsQuery.queryKey, (weights) => {
          const others = weights?.filter((w) => w.date !== date);
          return value === null
            ? others
            : others &&
                [...others, { date, weight: value }].sort((a, b) => a.date.localeCompare(b.date));
        });
      }
    }
    return arrived;
  } finally {
    if (turns.get(turn) === request) turns.delete(turn);
    setMoving(moving.filter((m) => m !== item));
  }
}

/**
 * Writes the figures of a day without making anyone wait: they show from the tap, with a notice that
 * takes them back. Refused, the day returns to what it was and the same figures can be sent again.
 */
export function writeDay(
  queryClient: QueryClient,
  date: string,
  from: BodyDay,
  to: BodyDay,
  /** None for what is itself being taken back. */
  notice?: string,
): void {
  const account = getWorkoutAccount();
  const changed = (['weight', 'steps'] as const).filter((metric) => from[metric] !== to[metric]);
  if (!changed.length) return;
  const sent = changed.map((metric) => send(queryClient, metric, date, to[metric]));
  const shown = notice
    ? undoNotice(notice, async () => writeDay(queryClient, date, to, from))
    : undefined;
  void Promise.allSettled(sent).then((answers) => {
    if (account !== getWorkoutAccount()) return;
    // Kept here without a network has its own notice, and the day shows it.
    const kept = answers.some((a) => a.status === 'fulfilled' && !a.value);
    // With another figure of that day behind it, the one refused no longer matters.
    const refused = changed.filter(
      (metric, i) => answers[i].status === 'rejected' && !turns.has(turnOf(metric, date)),
    );
    if (shown && (kept || refused.length)) toast.dismiss(shown);
    if (refused.length) {
      const reason = answers.find((a) => a.status === 'rejected')?.reason;
      const again = { ...from };
      for (const metric of refused) again[metric] = to[metric];
      retryNotice(apiErrorMessage(reason, 'No se ha podido guardar'), () =>
        writeDay(queryClient, date, from, again, notice),
      );
    }
    if (answers.some((a) => a.status === 'fulfilled' && a.value))
      void invalidateBodyViews(queryClient);
  });
}
