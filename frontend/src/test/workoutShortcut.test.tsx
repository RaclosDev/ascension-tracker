import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { format } from 'date-fns';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('../api/client', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

vi.mock('../lib/workout/exercises', async (original) => {
  const catalog = { data: [], isLoading: false };
  return { ...(await original<object>()), useExerciseCatalog: () => catalog };
});

import api from '../api/client';
import Dashboard from '../components/workout/dashboard';
import WorkoutPage from '../pages/WorkoutPage';
import { workoutHome } from '../utils/routePreload';
import { todayPlansQuery } from '../lib/coach/today';
import { recentWorkoutsQuery } from '../lib/workout/api';
import { useWorkoutStore } from '../lib/workout/store';

const day = { id: 'd1', name: 'Torso pautado', exercises: [] };
const open = (
  plans: unknown[],
  page = <Dashboard />,
  more: (url: string) => unknown = () => null,
) => {
  vi.mocked(api.get).mockImplementation(async (url: string) =>
    url.startsWith('/coaching/today') ? { data: plans } : { data: more?.(url) || [] },
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (more) {
    // Seen before: the plan of today and the last sessions are at hand from the first render.
    client.setQueryData(todayPlansQuery(format(new Date(), 'yyyy-MM-dd')).queryKey, []);
    client.setQueryData(recentWorkoutsQuery.queryKey, []);
  }
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/workout?abrir=1']}>{page}</MemoryRouter>
    </QueryClientProvider>,
  );
};

afterEach(() => {
  cleanup();
  useWorkoutStore.setState({ active: null, startOpen: false });
});

it('starts the coach’s session of today, even for who has nothing else to choose from', async () => {
  open([{ phase: 'ACTIVE', day, otherDays: [], completedWorkoutId: null }]);
  await waitFor(() => expect(useWorkoutStore.getState().active?.name).toBe('Torso pautado'), {
    timeout: 4000,
  });
});

it('without one, and nothing to choose from, goes straight to an empty session', async () => {
  open([]);
  await waitFor(() => expect(useWorkoutStore.getState().active).toBeTruthy(), { timeout: 4000 });
  expect(useWorkoutStore.getState().active?.name).not.toBe('Torso pautado');
});

it.each(['home', 'history'] as const)(
  'on the page itself, coming from %s, opens the choice and leaves it open',
  async (tab) => {
    await workoutHome(); // its code already here: page and Resumen mount together
    vi.spyOn(useWorkoutStore.persist, 'hasHydrated').mockReturnValue(true);
    useWorkoutStore.setState({ tab });
    open(
      [],
      <WorkoutPage />,
      (url) =>
        url.startsWith('/workouts/templates') && [{ id: 't', name: 'Pierna', exercises: [] }],
    );
    await screen.findByRole('dialog', { name: 'Empezar entreno' }, { timeout: 4000 });
    await new Promise((next) => setTimeout(next, 100));
    expect(screen.getByRole('dialog', { name: 'Empezar entreno' })).toBeInTheDocument();
  },
);
