import { estimateWithEffort, recordedPowerSets, type Lift } from '../powerlifting';
import type { RecentWorkout } from '../workout/types';

export function powerProgress(
  history: RecentWorkout[],
  since: number,
  until: number,
  mappings: import('./powerlifting').PowerExerciseMapping[] = [],
  includeVariations = false,
) {
  const sets = recordedPowerSets(history, mappings, includeVariations).filter(
    (s) => s.date >= since && s.date <= until,
  );
  return (['squat', 'bench', 'deadlift'] as Lift[]).map((lift) => {
    const rows = sets.filter((s) => s.lift === lift);
    const single = rows
      .filter((s) => s.reps === 1)
      .sort((a, b) => b.weight - a.weight || b.date - a.date)[0];
    const estimate = rows
      .flatMap((s) => {
        const e1rm = estimateWithEffort(s.weight, s.reps, s.rpe);
        return e1rm === null ? [] : [{ kg: Math.round(e1rm * 10) / 10, date: s.date }];
      })
      .sort((a, b) => b.kg - a.kg || b.date - a.date)[0];
    const byWeek = new Map<string, typeof rows>();
    for (const row of rows) {
      const monday = new Date(row.date);
      monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
      const key = `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, '0')}-${String(monday.getDate()).padStart(2, '0')}`;
      byWeek.set(key, [...(byWeek.get(key) ?? []), row]);
    }
    const summarize = (entries: typeof rows) => {
      const rpes = entries.flatMap((s) => (s.rpe === null ? [] : [s.rpe]));
      const e1rms = entries.flatMap((s) => {
        const e1rm = estimateWithEffort(s.weight, s.reps, s.rpe);
        return e1rm === null ? [] : [Math.round(e1rm * 10) / 10];
      });
      return {
        /** The best estimated 1RM of these sets, or null without any of 1 to 10 reps. */
        e1rm: e1rms.length ? Math.max(...e1rms) : null,
        sets: entries.length,
        reps: entries.reduce((sum, s) => sum + s.reps, 0),
        volume: entries.reduce((sum, s) => sum + s.weight * s.reps, 0),
        maxLoad: entries.reduce((max, s) => Math.max(max, s.weight), 0),
        rpe: rpes.length ? rpes.reduce((sum, n) => sum + n, 0) / rpes.length : null,
        rpeCount: rpes.length,
      };
    };
    return {
      lift,
      ...summarize(rows),
      single,
      estimate,
      weeks: [...byWeek]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([week, entries]) => ({ week, ...summarize(entries) })),
    };
  });
}
