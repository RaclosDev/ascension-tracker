import { describe, expect, it } from 'vitest';
import type { ProgramExercise } from './coachPrograms';
import { putBack, tidySupersets, withSuperset } from './superset';

const session = (...groups: (number | null)[]) =>
  groups.map((supersetGroup, i) => ({ exerciseId: `e${i}`, supersetGroup }) as ProgramExercise);
const groups = (exercises: ProgramExercise[]) => exercises.map((e) => e.supersetGroup);

describe('withSuperset', () => {
  it('pairs two exercises under a number nobody else uses', () => {
    expect(groups(withSuperset(session(1, 1, null, null), 2, 3))).toEqual([1, 1, 2, 2]);
  });
  it('joins the group the other exercise already has', () => {
    expect(groups(withSuperset(session(1, 1, null), 2, 0))).toEqual([1, 1, 1]);
  });
  it('undoes the pair and leaves nobody alone in a group', () => {
    expect(groups(withSuperset(session(1, 1, null), 0, null))).toEqual([null, null, null]);
    expect(groups(withSuperset(session(1, 1, null), 0, 2))).toEqual([2, null, 2]);
  });
  it('frees the one left behind when its pair leaves the session', () => {
    expect(groups(tidySupersets(session(1, null, 2, 2)))).toEqual([null, null, 2, 2]);
  });
});

describe('putBack', () => {
  const pair = session(1, 1, null);
  const without = tidySupersets(pair.filter((_, i) => i !== 0));
  it('brings back the exercise with the turns it did', () => {
    expect(putBack(without, pair, 0)).toEqual(pair);
    const more = [...without, ...session(null).map((e) => ({ ...e, exerciseId: 'nuevo' }))];
    expect(groups(putBack(more, pair, 0))).toEqual([1, 1, null, null]);
  });
  it('adds nothing if it is already back', () => {
    expect(putBack(pair, pair, 0)).toEqual(pair);
  });
});
