import type { RecentSet, RecentWorkout } from '@/lib/workout/types';
import type { DoseUnit } from '@/lib/workout/hold';
import { clockText } from '@/lib/workout/format';

interface LastDone {
  /** When the session started, in ms. */
  date: number;
  variant?: { grip?: string; machine?: string };
  /** Working sets the athlete completed, in order. */
  sets: RecentSet[];
}

export interface ExerciseUse {
  exerciseId: string;
  /** Sessions it appears in. */
  times: number;
  last: LastDone;
  /** The latest sessions with it, newest first: the trend a coach reads before the next load. */
  recent: LastDone[];
}

const RECENT = 5;

const kilos = (weight: string) => String(weight).replace('.', ',');

const worked = (set: RecentSet) =>
  set.completed &&
  set.type !== 'warmup' &&
  !!(set.weight || set.reps || set.distance || set.duration);

/** «6 km · 25:30»: what a cardio set has instead of kilos and reps. */
const cardioText = (set: RecentSet) =>
  [set.distance && `${kilos(set.distance)} km`, clockText(set.duration)]
    .filter(Boolean)
    .join(' · ');

/** "80 kg × 6", or only the part the athlete logged. */
export const setText = (set: RecentSet) =>
  set.weight && set.reps
    ? `${kilos(set.weight)} kg × ${set.reps}`
    : set.weight
      ? `${kilos(set.weight)} kg`
      : set.reps
        ? `${set.reps} reps`
        : cardioText(set);

/** What was done in an exercise on one line: "3 × 5 · 102,5 kg", "12/10/8 · 50–54 kg". */
export function doneText(all: RecentSet[], unit: DoseUnit = '') {
  const main = all.filter(worked);
  // Only a warm-up done is still something done.
  const sets = main.length ? main : all.filter((set) => worked({ ...set, type: 'normal' }));
  if (!sets.length) return '';
  if (sets.every((set) => !set.weight && !set.reps)) return sets.map(cardioText).join(' / ');
  const reps = sets.map((set) => set.reps || '–');
  // «4/4/4/3» already counts the sets.
  const dose =
    (reps.every((r) => r === reps[0]) ? `${sets.length} × ${reps[0]}` : reps.join('/')) +
    (unit && ` ${unit}`);
  const weights = sets.map((set) => Number(set.weight)).filter((n) => n > 0);
  if (!weights.length) return dose;
  const low = Math.min(...weights);
  const high = Math.max(...weights);
  return `${dose} · ${low === high ? kilos(String(high)) : `${kilos(String(low))}–${kilos(String(high))}`} kg`;
}

/** The heaviest set of a session: what a coach looks at before writing the next load. */
export function bestSet<T extends RecentSet>(sets: T[]) {
  return sets.reduce<T | null>(
    (best, set) => (!best || Number(set.weight) > Number(best.weight) ? set : best),
    null,
  );
}

/** Every exercise the athlete has logged, most trained first. `history` is newest first. */
export function exerciseUse(history: RecentWorkout[]): ExerciseUse[] {
  const uses = new Map<string, ExerciseUse>();
  for (const workout of history)
    for (const exercise of workout.exercises) {
      const sets = exercise.sets.filter(worked);
      if (!sets.length) continue;
      const use = uses.get(exercise.exerciseId);
      const done = { date: workout.startedAt, variant: exercise.variant, sets };
      if (use) {
        use.times++;
        if (use.recent.length < RECENT) use.recent.push(done);
      } else
        uses.set(exercise.exerciseId, {
          exerciseId: exercise.exerciseId,
          times: 1,
          last: done,
          recent: [done],
        });
    }
  return [...uses.values()].sort((a, b) => b.times - a.times || b.last.date - a.last.date);
}

/** Exercises the athlete usually trains in the same session as the given ones, closest first. */
export function companions(history: RecentWorkout[], ids: string[]): string[] {
  const together = new Map<string, number>();
  for (const workout of history) {
    const logged = workout.exercises.map((exercise) => exercise.exerciseId);
    const shared = logged.filter((id) => ids.includes(id)).length;
    if (!shared) continue;
    for (const id of logged)
      if (!ids.includes(id)) together.set(id, (together.get(id) ?? 0) + shared);
  }
  return [...together.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}
