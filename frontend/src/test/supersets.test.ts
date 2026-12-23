import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', () => ({
  get: vi.fn().mockResolvedValue(null),
  set: vi.fn().mockResolvedValue(undefined),
  del: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../lib/workout/notifications', () => ({
  scheduleServerRestTimer: vi.fn(),
  cancelServerRestTimer: vi.fn(),
  dismissRestNotifications: vi.fn(),
}));

import { useWorkoutStore } from '../lib/workout/store';

const store = () => useWorkoutStore.getState();
const row = (i: number) => store().active!.exercises[i];
const tick = (i: number, set: number) => store().toggleSet(row(i).id, row(i).sets[set].id);
const resting = () => store().restUntil !== null;
const start = (sets: number[], rest: (number | null)[] = []) =>
  store().startFromProgramDay({
    id: 'd1',
    name: 'Torso',
    exercises: sets.map((n, i) => ({
      exerciseId: `e${i}`,
      sets: n,
      // The last one goes on its own.
      supersetGroup: i < 2 ? 1 : null,
      restSeconds: rest[i],
      notes: '',
    })),
  });

beforeEach(() => useWorkoutStore.setState({ active: null, restUntil: null, restPreset: 90 }));

it('rests when the round is closed, not between its two exercises', () => {
  start([3, 3, 2], [120, null, 60]);
  tick(0, 0);
  expect(resting()).toBe(false);
  tick(1, 0);
  expect(resting()).toBe(true);
  // Written on the first of the two, it is the rest of the round.
  expect(store().restTotal).toBe(120);
});

it('has one rest for the round, whichever exercise closes it', () => {
  start([3, 4, 2], [120, null, 60]);
  store().setExerciseRestTimer('e1', 45);
  tick(1, 0);
  tick(0, 0);
  expect(store().restTotal).toBe(45);
  // The one with a set more finishes alone, with the same rest.
  for (const set of [1, 2]) {
    tick(0, set);
    tick(1, set);
  }
  tick(1, 3);
  expect(store().restTotal).toBe(45);
});

it('ends the rest of the last round when the next one starts', () => {
  start([3, 3, 2]);
  tick(0, 0);
  tick(1, 0);
  tick(0, 1);
  expect(resting()).toBe(false);
});

it('rests as always once the partner has no sets left, or is being skipped', () => {
  start([3, 1, 2]);
  tick(0, 0);
  tick(1, 0);
  tick(0, 1);
  expect(resting()).toBe(true);

  store().discardWorkout();
  start([3, 3, 2]);
  tick(0, 0);
  tick(0, 1);
  expect(resting()).toBe(true);
});

it('counts the turns in working sets: a warm-up is one exercise’s own', () => {
  start([4, 3, 2]);
  store().updateSet(row(0).id, row(0).sets[0].id, { type: 'warmup' });
  tick(0, 0);
  expect(resting()).toBe(true);
  tick(0, 1);
  expect(resting()).toBe(false);
  tick(1, 0);
  expect(resting()).toBe(true);
});

it('rests what the athlete picked for the exercise, also in a superset', () => {
  start([3, 3, 2], [90, 90, 60]);
  store().setExerciseRestTimer('e1', 180);
  tick(0, 0);
  tick(1, 0);
  expect(store().restTotal).toBe(180);
});

it('is no superset once the partner is taken out, nor for the exercise on its own', () => {
  start([3, 3, 2]);
  store().removeExercise(row(1).id);
  tick(0, 0);
  expect(resting()).toBe(true);
  store().skipRest();
  tick(1, 0);
  expect(resting()).toBe(true);
});

it('keeps the athlete’s own turns from the session to the template and to the next session', () => {
  const plan = (ids: string[]) => ({
    id: 't',
    name: 'Torso',
    exercises: ids.map((exerciseId) => ({ exerciseId, sets: 2 })),
  });
  store().startFromTemplate(plan(['a', 'b', 'c']), []);
  store().setSuperset(row(1).id, 'join');
  tick(1, 0);
  expect(resting()).toBe(false);
  tick(2, 0);
  expect(resting()).toBe(true);

  const template = store().saveAsTemplate()!;
  expect(template.exercises.map((e) => e.supersetGroup)).toEqual([null, 1, 1]);
  const before = row(1).supersetId;
  store().discardWorkout();
  store().startFromTemplate(template, []);
  expect(row(0).supersetId).toBeUndefined();
  expect(row(1).supersetId).toBe(row(2).supersetId);
  expect(row(1).supersetId).not.toBe(before);

  const done = { ...store().active!, id: 'w', finishedAt: 2 };
  store().discardWorkout();
  store().startFromHistory(done);
  expect(row(1).supersetId).toBe(row(2).supersetId);
  store().removeExercise(row(1).id);
  expect(store().active!.exercises.map((e) => e.supersetId)).toEqual([undefined, undefined]);
});

it('after changing one of the two halfway, the round goes on with the new one', () => {
  start([3, 3, 2]);
  tick(0, 0);
  tick(1, 0);
  store().skipRest();
  store().openSwap(row(1).id);
  store().swapExercise({ exerciseId: 'other' }, []);
  tick(0, 1);
  expect(resting()).toBe(false);
  tick(2, 0);
  expect(resting()).toBe(true);
  store().skipRest();
  tick(0, 2);
  expect(resting()).toBe(false);
});
