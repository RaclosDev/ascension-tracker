import { cleanup, render, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('../api/client', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

import api from '../api/client';
import Dashboard from '../components/workout/dashboard';
import { useWorkoutStore } from '../lib/workout/store';

const day = { id: 'd1', name: 'Torso pautado', exercises: [] };
const open = (plans: unknown[]) => {
  vi.mocked(api.get).mockImplementation(async (url: string) =>
    url.startsWith('/coaching/today') ? { data: plans } : { data: [] },
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/workout?abrir=1']}>
        <Dashboard />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

afterEach(() => {
  cleanup();
  useWorkoutStore.setState({ active: null, startOpen: false });
});

it('starts the coach’s session of today, even for who has nothing else to choose from', async () => {
  open([{ phase: 'ACTIVE', day, otherDays: [], completedWorkoutId: null }]);
  await waitFor(() => expect(useWorkoutStore.getState().active?.name).toBe('Torso pautado'));
});

it('without one, and nothing to choose from, goes straight to an empty session', async () => {
  open([]);
  await waitFor(() => expect(useWorkoutStore.getState().active).toBeTruthy());
  expect(useWorkoutStore.getState().active?.name).not.toBe('Torso pautado');
});
