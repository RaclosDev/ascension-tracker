import { beforeEach, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('idb-keyval', () => ({
  get: vi.fn().mockResolvedValue(undefined),
  set: vi.fn().mockResolvedValue(undefined),
  del: vi.fn().mockResolvedValue(undefined),
  createStore: vi.fn(),
  clear: vi.fn(),
}));
vi.mock('@/api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn() },
  memoryToken: null,
}));

import api from '@/api/client';
import { ExerciseCard } from '@/components/workout/exercise-card';
import ExercisesView from '@/components/workout/exercises-view';
import { toPrescribedDay, type TodayDay } from '@/lib/coach/today';
import { useWorkoutStore } from '@/lib/workout/store';
import type { RecentWorkout } from '@/lib/workout/types';

const get = vi.mocked(api.get);
const inApp = (ui: React.ReactElement) =>
  render(
    <MemoryRouter>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        {ui}
      </QueryClientProvider>
    </MemoryRouter>,
  );
const day: TodayDay = {
  id: 'd1',
  week: 1,
  dayIndex: 1,
  name: 'Banca',
  notes: null,
  exercises: [
    {
      exerciseId: 'bench-press',
      exerciseName: 'Press de Banca con Barra',
      sets: 3,
      repsMin: 5,
      repsMax: 5,
      targetRpe: 8,
      targetRir: null,
      restSeconds: 120,
      loadHint: null,
      supersetGroup: null,
      notes: 'Pausa de 2 s en el pecho',
      prescription: { load: { mode: 'KG', amount: 100, unit: 'TOTAL' }, sets: null },
    },
  ],
} as unknown as TodayDay;

beforeEach(() => {
  get.mockReset().mockResolvedValue({ data: [] });
  useWorkoutStore.setState({ active: null, swapRowId: null });
});

it('leaves the kilos and the note of the coach with the exercise they were for', () => {
  const store = useWorkoutStore.getState;
  store().startFromProgramDay(toPrescribedDay(day));
  const { id } = store().active!.exercises[0];
  inApp(<ExerciseCard rowId={id} index={0} total={1} />);
  const plan = () => document.querySelector('.workout-coach-plan')?.textContent ?? '';
  expect(plan()).toMatch(/100\skg/);
  expect(plan()).toContain('Pausa de 2 s');

  // Last time it was lifted with less than what is asked for now.
  const past = [
    {
      id: 'w1',
      name: 'A',
      startedAt: 1,
      finishedAt: 2,
      exercises: [
        {
          exerciseId: 'bench-press',
          sets: [{ id: 's', type: 'normal', weight: '92.5', reps: '5', completed: true }],
        },
      ],
    },
  ] as unknown as RecentWorkout[];
  const kilos = () => store().active!.exercises[0].sets.map((set) => set.weight);
  const swap = (exerciseId: string) =>
    act(() => {
      store().openSwap(id);
      store().swapExercise({ exerciseId }, past);
    });
  swap('aperturas-mancuernas');
  expect(plan()).not.toMatch(/kg|Pausa/);
  expect(kilos()).toEqual(['', '', '']);
  expect(plan()).toContain('3 × 5');
  expect(plan()).toContain('RPE 8');

  // Changed back, it is the one the coach wrote.
  swap('bench-press');
  expect(kilos()).toEqual(['100', '100', '100']);
  expect(plan()).toMatch(/100\skg/);
  expect(plan()).toContain('Pausa de 2 s');
});

it('shows the catalogue and says so when the own exercises cannot be read', async () => {
  get.mockImplementation((url: string) =>
    url === '/workouts/custom-exercises'
      ? Promise.reject(Object.assign(new Error('500'), { response: { status: 500 } }))
      : Promise.resolve({ data: [] }),
  );
  inApp(<ExercisesView />);
  expect(await screen.findByRole('button', { name: 'Reintentar' })).toBeTruthy();
  expect(document.querySelector('.ex-panel input')).toBeTruthy();
  const asked = get.mock.calls.filter(([url]) => url === '/workouts/custom-exercises').length;
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(screen.getByRole('button', { name: 'Reintentar' })).toBeTruthy();
  expect(asked).toBeLessThan(4);
  expect(get.mock.calls.filter(([url]) => url === '/workouts/custom-exercises')).toHaveLength(
    asked,
  );
});
