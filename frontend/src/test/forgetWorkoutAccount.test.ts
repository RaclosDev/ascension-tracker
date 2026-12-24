import { beforeEach, expect, it, vi } from 'vitest';

const disk = vi.hoisted(() => new Map<string, unknown>());
vi.mock('idb-keyval', () => ({
  get: async (name: string) => disk.get(name),
  set: async (name: string, value: unknown) => void disk.set(name, value),
  del: async (name: string) => void disk.delete(name),
}));

import { forgetWorkoutAccount, workoutAccountKey, workoutStorage } from '@/lib/workout/storage';

beforeEach(() => disk.clear());

it('takes the workouts of a deleted account off the device, and only its own', async () => {
  const gone = workoutAccountKey('gone@test.local');
  const other = workoutAccountKey('other@test.local');
  await workoutStorage.setItem(gone, '{"state":{"outbox":[1]}}');
  await workoutStorage.setItem(other, '{"state":{"outbox":[2]}}');

  await forgetWorkoutAccount(' Gone@test.local');
  expect([...disk.keys()]).toEqual([other]);

  // The store is open until the session closes, and saves itself once more.
  await workoutStorage.setItem(gone, '{"state":{"outbox":[1,3]}}');
  expect([...disk.keys()]).toEqual([other]);
});
