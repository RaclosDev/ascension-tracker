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

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Puts back the exercise taken out of `before`, with whoever did turns with it, over whatever has been
 * done since. Already back by another way (Ctrl+Z), nothing is added.
 */
export function putBack(
  now: ProgramExercise[],
  before: ProgramExercise[],
  index: number,
): ProgramExercise[] {
  const removed = before[index];
  if (same(now, tidySupersets(before.filter((_, i) => i !== index)))) return before;
  if (now.length >= before.length && now.some((e) => same(e, removed))) return now;
  const list = [...now.slice(0, index), removed, ...now.slice(index)];
  const partner = (e: ProgramExercise, i: number) =>
    removed.supersetGroup != null &&
    e.supersetGroup == null &&
    before[i]?.supersetGroup === removed.supersetGroup &&
    before[i].exerciseId === e.exerciseId;
  return tidySupersets(
    list.map((e, i) => (partner(e, i) ? { ...e, supersetGroup: removed.supersetGroup } : e)),
  );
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
