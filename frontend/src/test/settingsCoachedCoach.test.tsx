import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../api/client', () => ({
  default: { get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() },
}));
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { email: 'a@test' }, logout: vi.fn() }),
}));

import api from '../api/client';
import SettingsPage from '../pages/SettingsPage';

const link = {
  linkId: 'l1',
  coach: { name: 'Marta', email: 'm@test', picture: null },
  permissions: {
    training: true,
    nutrition: false,
    body: false,
    editTraining: false,
    editNutrition: false,
  },
  since: '2026-12-01T10:00:00Z',
};
let coaches: unknown[];

beforeEach(() => {
  vi.mocked(api.get).mockImplementation(async (url) => {
    if (url === '/settings') return { data: { goalWeight: 75, kcal: 2000, appModules: 'FULL' } };
    if (url === '/coach/profile') return { data: { coach: true } };
    if (url === '/coaching/coaches') return { data: coaches };
    if (url === '/coaching/access-log' || url.startsWith('/weights')) return { data: [] };
    return { data: null };
  });
});

const open = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={['/settings?section=coach']}>
        <SettingsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );

it('a coach with a coach of their own sees them in settings and can end it', async () => {
  coaches = [link];
  open();
  expect(await screen.findByText('Marta')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Entrenador' })).toBeTruthy();
  expect(screen.queryByRole('link', { name: 'Macros' })).toBeNull();
  expect(screen.getByRole('button', { name: /terminar/i })).toBeTruthy();
});

it('a coach without one keeps only their sections', async () => {
  coaches = [];
  open();
  await waitFor(() => expect(screen.queryByRole('link', { name: 'Macros' })).toBeNull());
  await waitFor(() => expect(screen.queryByRole('link', { name: 'Entrenador' })).toBeNull());
  expect(screen.getByRole('link', { name: 'Apariencia' })).toBeTruthy();
});
