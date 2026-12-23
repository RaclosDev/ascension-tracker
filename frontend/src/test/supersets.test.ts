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
