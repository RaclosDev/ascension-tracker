import { afterEach, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import toast from 'react-hot-toast';
import api from '../api/client';
import { createAppQueryClient } from '../lib/queryClient';
import { useImportWorkouts } from '../lib/workout/api';
import type { CompletedWorkout, Exercise } from '../lib/workout/types';

vi.mock('../api/client', () => ({ default: { post: vi.fn() } }));
afterEach(() => vi.restoreAllMocks());

const HOUR = 3600000;
const workout = (startedAt: number, exerciseId: string) =>
  ({ id: `${startedAt}`, name: 'Día', startedAt, exercises: [{ exerciseId }] }) as CompletedWorkout;
type Batch = { workouts: CompletedWorkout[]; customExercises: Exercise[] };
const start = (workouts: CompletedWorkout[]) => {
  const client = createAppQueryClient();
  const { result } = renderHook(() => useImportWorkouts(), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  result.current.mutate({ workouts, customExercises: [{ id: 'a' }, { id: 'b' }] as Exercise[] });
  return result;
};
const sent = () => vi.mocked(api.post).mock.calls.map(([, body]) => body as Batch);

it('sends a history of years in turns, each workout once and the ones of a day together', async () => {
  vi.mocked(api.post).mockImplementation((_, body) => {
    const { workouts, customExercises } = body as Batch;
    return Promise.resolve({
      data: {
        importedWorkouts: workouts.length,
        createdExercises: customExercises.length,
        totalSets: 1,
        skippedWorkouts: 1,
      },
    });
  });
  // Two a day, an hour apart.
  const all = Array.from({ length: 1201 }, (_, i) =>
    workout(Math.floor(i / 2) * 24 * HOUR + (i % 2) * HOUR, i < 600 ? 'a' : 'b'),
  );
  const result = start([...all].reverse());
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(result.current.data).toEqual({
    importedWorkouts: 1201,
    createdExercises: 4,
    totalSets: 3,
    skippedWorkouts: 3,
  });
  const batches = sent().map(({ workouts }) => workouts);
  expect(batches.flat()).toEqual(all);
  expect(Math.max(...batches.map((b) => b.length))).toBeLessThanOrEqual(501);
  for (const batch of batches.slice(1)) expect(batch[0].startedAt % (24 * HOUR)).toBe(0);
});

it('says that a part is missing when the connection goes halfway', async () => {
  const done = { importedWorkouts: 500, createdExercises: 0, totalSets: 1, skippedWorkouts: 0 };
  vi.mocked(api.post)
    .mockResolvedValueOnce({ data: done })
    .mockRejectedValueOnce(new AxiosError('Network Error', AxiosError.ERR_NETWORK));
  const notice = vi.spyOn(toast, 'error');
  const result = start(Array.from({ length: 700 }, (_, i) => workout(i * 24 * HOUR, 'a')));
  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(notice).toHaveBeenCalledExactlyOnceWith(
    'Sin conexión: falta una parte. Importa el archivo otra vez cuando vuelva.',
  );
});
