import type { ActiveWorkout, WorkoutExercise } from './types';

/** Changed by the athlete for another one: the sets asked for stand, the kilos and the note do not. */
export const isSwapped = (
  active: ActiveWorkout | null | undefined,
  row: WorkoutExercise | undefined,
): boolean => {
  const planned = row && active?.coachExerciseIds?.[row.id];
  return !!planned && planned !== row.exerciseId;
};

/** «3 × 5 · 100 kg · RPE 8» without its load; nothing when no other part is left. */
export const withoutLoad = (text: string | undefined) =>
  text
    ?.split(' · ')
    .filter((part) => !/kg|%/.test(part))
    .join(' · ') || undefined;
