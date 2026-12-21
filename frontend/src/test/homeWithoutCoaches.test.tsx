import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../api/client', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

import api from '../api/client';
import DashboardPage from '../pages/DashboardPage';
import { SETTINGS_FIXTURE, WEIGHTS_DASHBOARD_FIXTURE } from '../../tests/helpers/fixtures';

afterEach(cleanup);

it('enseña el Inicio aunque falle la lista de entrenadores, sin esperar a los reintentos', async () => {
  vi.mocked(api.get).mockImplementation(async (url: string) => {
    if (url.startsWith('/coaching')) throw new Error('Network Error');
    if (url.startsWith('/settings')) return { data: SETTINGS_FIXTURE };
    if (url.startsWith('/weights/dashboard')) return { data: WEIGHTS_DASHBOARD_FIXTURE };
    return { data: [] };
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: 3, retryDelay: 60_000 } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  expect(await screen.findByRole('region', { name: 'Peso de hoy' })).toBeInTheDocument();
  client.clear();
});
