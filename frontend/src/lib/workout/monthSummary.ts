import { addMonths, endOfMonth, format, startOfMonth } from 'date-fns';
import { missedLift, sessionVolume } from './format';
import { workoutVariantKey } from '../../utils/workoutRecords';
import type { RecentWorkout } from './types';
import type { WeightEntry } from '../../types/api';

export interface MonthFigures {
  count: number;
  time: number;
  volume: number;
}
interface MonthRecord {
  exerciseId: string;
  variant?: { grip?: string; machine?: string };
  kg: number;
  before: number;
}

const figures = (workouts: RecentWorkout[]): MonthFigures => ({
  count: workouts.length,
  time: workouts.reduce((n, w) => n + Math.max(0, w.finishedAt - w.startedAt), 0),
  volume: workouts.reduce((n, w) => n + sessionVolume(w.exercises), 0),
});

/** The heaviest set of each exercise, in the variant it was done. */
function heaviest(workouts: RecentWorkout[]) {
  const best = new Map<string, Omit<MonthRecord, 'before'>>();
  for (const workout of workouts)
    for (const { exerciseId, variant, sets } of workout.exercises) {
      const key = workoutVariantKey(exerciseId, variant);
      for (const set of sets) {
        const kg = Number.parseFloat(set.weight);
        if (!set.completed || missedLift(set) || !(kg > (best.get(key)?.kg ?? 0))) continue;
        best.set(key, { exerciseId, variant, kg });
      }
    }
  return best;
}

/**
 * A month against the one before. The month under way is measured against the same days of the last one:
 * against all of it, every month would start out losing.
 */
export function monthSummary(history: RecentWorkout[], month: Date, now = new Date()) {
  const start = startOfMonth(month);
  const end = addMonths(start, 1);
  const before = addMonths(start, -1);
  const underWay = now >= start && now < end;
  const sameDay = new Date(before);
  sameDay.setDate(Math.min(now.getDate(), endOfMonth(before).getDate()) + 1);
  const beforeEnd = underWay ? sameDay : start;
  const between = (from: Date, to: Date) =>
    history.filter((w) => w.startedAt >= from.getTime() && w.startedAt < to.getTime());

  const own = between(start, end);
  const earlier = heaviest(between(new Date(0), start));
  const records: MonthRecord[] = [...heaviest(own)]
    .flatMap(([key, best]) => {
      const was = earlier.get(key)?.kg ?? 0;
      return was > 0 && best.kg > was ? [{ ...best, before: was }] : [];
    })
    .sort((a, b) => b.kg / b.before - a.kg / a.before);
  return {
    own: figures(own),
    before: figures(between(before, beforeEnd)),
    /** Its last day counted: «hasta el 23». */
    beforeUntil: underWay && beforeEnd < start ? beforeEnd.getDate() - 1 : null,
    records,
  };
}

/** The last weight of the month and the last of the one before, up to the same day when it is under way. */
export function monthWeight(weights: WeightEntry[], month: Date, until: number | null = null) {
  const key = format(month, 'yyyy-MM');
  const sorted = [...weights].sort((a, b) => a.date.localeCompare(b.date));
  const own = sorted.filter((entry) => entry.date.startsWith(key));
  const last = own.at(-1);
  if (!last) return null;
  const previous = format(addMonths(startOfMonth(month), -1), 'yyyy-MM');
  const before = sorted
    .filter((entry) => entry.date.startsWith(previous))
    .filter((entry) => !until || Number(entry.date.slice(8, 10)) <= until)
    .at(-1);
  return { last: last.weight, before: before?.weight ?? null };
}
