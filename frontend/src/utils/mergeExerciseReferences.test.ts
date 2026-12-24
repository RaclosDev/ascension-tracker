import { afterEach, expect, it, vi } from 'vitest';
import api from '../api/client';
import { mergeExerciseReferences } from './mergeExerciseReferences';
import { useWorkoutStore } from '../lib/workout/store';
import { createAppQueryClient } from '../lib/queryClient';
import { serverExerciseIds, withServerIds } from '../lib/workout/outbox';
import type { Exercise, WorkoutExercise } from '../lib/workout/types';
import { setWorkoutAccountIdentity } from '../lib/workout/accountIdentity';
vi.mock('../api/client', () => ({ default: { get: vi.fn(), post: vi.fn(), delete: vi.fn() } }));
afterEach(() => {
  vi.resetAllMocks();
  useWorkoutStore.setState({ active: null, outbox: [], pendingExercises: [], restTimers: {} });
  serverExerciseIds.clear();
  setWorkoutAccountIdentity(null);
});
it('delegates all history and template changes to one atomic server operation', async () => {
  vi.mocked(api.post).mockResolvedValueOnce({ data: { sourceDeleted: true } });
  await mergeExerciseReferences(createAppQueryClient(), 'source/id', 'target');
  expect(api.post).toHaveBeenCalledExactlyOnceWith('/workouts/exercises/source%2Fid/merge', {
    targetExerciseId: 'target',
  });
  expect(api.delete).not.toHaveBeenCalled();
});
it('propagates failure without deleting the source from the client', async () => {
  useWorkoutStore.setState({
    active: {
      name: 'Offline session',
      startedAt: 1,
      exercises: [{ id: 'row', exerciseId: 'source', notes: '', sets: [] }],
    },
  });
  vi.mocked(api.post).mockRejectedValueOnce(new Error('offline'));
  await expect(mergeExerciseReferences(createAppQueryClient(), 'source', 'target')).rejects.toThrow(
    'offline',
  );
  expect(api.delete).not.toHaveBeenCalled();
  expect(useWorkoutStore.getState().active?.exercises[0].exerciseId).toBe('source');
});

it('updates active offline references only after the server confirms the merge', async () => {
  let release: (() => void) | undefined;
  vi.mocked(api.post).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = () => resolve({ data: { sourceDeleted: true } });
      }),
  );
  useWorkoutStore.setState({
    active: {
      name: 'Offline session',
      startedAt: 1,
      exercises: [{ id: 'row', exerciseId: 'source', notes: '', sets: [] }],
    },
  });
  const request = mergeExerciseReferences(createAppQueryClient(), 'source', 'target');
  expect(useWorkoutStore.getState().active?.exercises[0].exerciseId).toBe('source');
  await vi.waitFor(() => expect(release).toBeDefined());
  release?.();
  await request;
  expect(useWorkoutStore.getState().active?.exercises[0].exerciseId).toBe('target');
});

it('does not change the active session of a different account after a late merge response', async () => {
  let release: (() => void) | undefined;
  vi.mocked(api.post).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = () => resolve({ data: { sourceDeleted: true } });
      }),
  );
  setWorkoutAccountIdentity('a@example.com');
  const request = mergeExerciseReferences(createAppQueryClient(), 'source', 'target');
  await vi.waitFor(() => expect(release).toBeDefined());
  setWorkoutAccountIdentity('b@example.com');
  useWorkoutStore.setState({
    active: {
      name: 'B session',
      startedAt: 1,
      exercises: [{ id: 'row', exerciseId: 'source', notes: '', sets: [] }],
    },
  });
  release?.();
  await request;
  expect(useWorkoutStore.getState().active?.exercises[0].exerciseId).toBe('source');
});

it('takes along what is still waiting on this device: finished workouts, templates and their rests', async () => {
  vi.mocked(api.post).mockResolvedValue({ data: {} });
  const row: WorkoutExercise = { id: 'row', exerciseId: 'source', notes: '', sets: [] };
  useWorkoutStore.setState({ restTimers: { source: 60, target: 180 } });
  useWorkoutStore.getState().queueWorkout({
    id: '',
    clientSessionId: 's',
    name: 'Tirón',
    startedAt: 1,
    finishedAt: 2,
    exercises: [row],
  });
  serverExerciseIds.set('made-here', 'source');
  await mergeExerciseReferences(createAppQueryClient(), 'source', 'target');
  const { outbox, restTimers } = useWorkoutStore.getState();
  expect(outbox[0].record.exercises[0].exerciseId).toBe('target');
  expect(restTimers.target).toBe(180);
  expect(
    withServerIds([{ exerciseId: 'made-here' }, row]).map(({ exerciseId }) => exerciseId),
  ).toEqual(['target', 'target']);
});

it('sends first an exercise the server does not know yet, and merges it under its real id', async () => {
  const made = {
    id: 'local',
    name: 'Remo raro',
    muscle: 'dorsales',
    equipment: 'polea',
  } as Exercise;
  useWorkoutStore.setState({ pendingExercises: [made] });
  vi.mocked(api.get).mockResolvedValue({ data: [] });
  vi.mocked(api.post).mockResolvedValue({ data: { ...made, id: 'real' } });
  await mergeExerciseReferences(createAppQueryClient(), 'local', 'target');
  expect(vi.mocked(api.post).mock.calls.map(([url]) => url)).toEqual([
    '/workouts/custom-exercises',
    '/workouts/exercises/real/merge',
  ]);
  expect(useWorkoutStore.getState().pendingExercises).toEqual([]);
  expect(withServerIds([{ exerciseId: 'local' }])).toEqual([{ exerciseId: 'target' }]);
});
