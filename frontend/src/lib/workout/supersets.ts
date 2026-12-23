import type { ActiveWorkout, WorkoutExercise } from './types';

/** The other exercises done in turns with this one. */
export const partnersOf = (exercises: WorkoutExercise[], row: WorkoutExercise) =>
  row.supersetId
    ? exercises.filter((other) => other.id !== row.id && other.supersetId === row.supersetId)
    : [];

/** Warm-ups are each one's own: the turns are of working sets. */
const working = (row: WorkoutExercise) => row.sets.filter((set) => set.type !== 'warmup');
const done = (row: WorkoutExercise) => working(row).filter((set) => set.completed).length;

/**
 * Whether the round goes on: a partner is exactly one set behind and still has one to do. Further behind,
 * it is being skipped or left for later, and there is a rest as with any other exercise.
 */
export const roundGoesOn = (exercises: WorkoutExercise[], row: WorkoutExercise) => {
  const partners = partnersOf(exercises, row);
  // Changed halfway, an exercise leaves its done sets behind and the new one starts at zero: with one of
  // those, the turns are counted by the sets still to do.
  const left = (one: WorkoutExercise) => working(one).length - done(one);
  const changed = partners.some(
    (other) => done(other) > 0 && left(other) === 0 && working(other).length < working(row).length,
  );
  return partners.some(
    (other) =>
      left(other) > 0 &&
      (done(other) === done(row) - 1 || (changed && left(other) === left(row) + 1)),
  );
};

/** The exercise whose rest counts: in turns, one for the whole round, that of the last of them. */
export const restRowOf = (exercises: WorkoutExercise[], row: WorkoutExercise) =>
  row.supersetId
    ? (exercises.filter((other) => other.supersetId === row.supersetId).at(-1) ?? row)
    : row;

/** The rest set for this exercise in this session; that of a round may be written on any of its exercises. */
export const plannedRest = (active: ActiveWorkout | null, row: WorkoutExercise | undefined) => {
  if (!active || !row) return undefined;
  const last = restRowOf(active.exercises, row);
  return [last, ...partnersOf(active.exercises, last)]
    .map((ex) => active.coachRest?.[ex.id])
    .find(Boolean);
};
