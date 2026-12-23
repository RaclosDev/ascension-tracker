import type { WorkoutExercise } from './types';

/** The other exercises done in turns with this one. */
export const partnersOf = (exercises: WorkoutExercise[], row: WorkoutExercise) =>
  row.supersetId
    ? exercises.filter((other) => other.id !== row.id && other.supersetId === row.supersetId)
    : [];

const done = (row: WorkoutExercise) => row.sets.filter((set) => set.completed).length;

/**
 * Whether the round goes on: a partner is exactly one set behind and still has one to do. Further behind,
 * it is being skipped or left for later, and there is a rest as with any other exercise.
 */
export const roundGoesOn = (exercises: WorkoutExercise[], row: WorkoutExercise) =>
  partnersOf(exercises, row).some(
    (other) => done(other) === done(row) - 1 && done(other) < other.sets.length,
  );
