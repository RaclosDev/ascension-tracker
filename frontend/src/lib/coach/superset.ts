import type { ProgramExercise } from './coachPrograms';

/**
 * Pairs one exercise of a session with another, or undoes it with `null`. The group number is ours to
 * pick: the coach chooses who goes with whom. A group left with a single exercise is no superset.
 */
export function withSuperset(
  exercises: ProgramExercise[],
  index: number,
  partner: number | null,
): ProgramExercise[] {
  const used = new Set(exercises.map((e) => e.supersetGroup));
  let free = 1;
  while (used.has(free)) free += 1;
  const group = partner == null ? null : (exercises[partner].supersetGroup ?? free);
  const next = exercises.map((e, i) =>
    i === index || i === partner ? { ...e, supersetGroup: group } : e,
  );
  return tidySupersets(next);
}

/** After an exercise leaves or arrives on its own, nobody stays paired with someone who is not there. */
export function tidySupersets(exercises: ProgramExercise[]): ProgramExercise[] {
  return exercises.map((e) =>
    e.supersetGroup != null &&
    exercises.filter((other) => other.supersetGroup === e.supersetGroup).length < 2
      ? { ...e, supersetGroup: null }
      : e,
  );
}
