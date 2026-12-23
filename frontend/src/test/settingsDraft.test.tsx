import { beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';

vi.mock('../api/client', () => ({
  default: { get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() },
}));
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { email: 'a@test' }, logout: vi.fn() }),
}));

import api from '../api/client';
import SettingsPage from '../pages/SettingsPage';
import { ConfirmationDialog } from '../components/ui/ConfirmationDialog';
import { clearSessionDrafts } from '../lib/sessionDrafts';
import { setWorkoutAccountIdentity } from '../lib/workout/accountIdentity';

let server: Record<string, unknown>;

beforeEach(() => {
  clearSessionDrafts();
  sessionStorage.clear();
  setWorkoutAccountIdentity('a@test');
  server = {
    startWeight: 80,
    goalWeight: 75,
    weeklyGoal: 0.5,
    startDate: '2026-11-01',
    kcal: 2000,
    macroStrategy: 'BALANCED',
    age: 30,
    heightCm: 172,
    sex: 'M',
    activityFactor: 1.2,
  };
  vi.mocked(api.get).mockImplementation(async (url) => {
    if (url === '/settings') return { data: { ...server } };
    if (url.startsWith('/weights')) return { data: [] };
    return { data: null };
  });
  vi.mocked(api.put).mockImplementation(async (_url, body) => {
    Object.assign(server, body);
    return { data: server };
  });
});

const open = () => {
  window.history.replaceState(null, '', '/settings?section=personal');
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <BrowserRouter>
        <Routes>
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<p>Otra pantalla</p>} />
        </Routes>
        <Link to="/dashboard">Inicio</Link>
      </BrowserRouter>
      <ConfirmationDialog />
    </QueryClientProvider>,
  );
};
const height = () => screen.findByLabelText(/altura/i);
const reopen = () => {
  cleanup();
  open();
};

it('what is half typed comes back after the session expires, over what is new on the server', async () => {
  open();
  fireEvent.change(await height(), { target: { value: '199' } });
  Object.assign(server, { goalWeight: 88 });
  reopen();
  await waitFor(async () => expect(await height()).toHaveValue(199));
  expect(screen.getByLabelText(/peso objetivo/i)).toHaveValue('88');
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' })));
  expect(server).toMatchObject({ heightCm: 199, goalWeight: 88 });

  server.heightCm = 180;
  reopen();
  await waitFor(async () => expect(await height()).toHaveValue(180));
});

it('is not shown to another account', async () => {
  open();
  fireEvent.change(await height(), { target: { value: '199' } });
  setWorkoutAccountIdentity('b@test');
  reopen();
  expect(await height()).toHaveValue(172);
});

it('leaving without saving forgets it', async () => {
  open();
  fireEvent.change(await height(), { target: { value: '199' } });
  fireEvent.click(screen.getByRole('link', { name: 'Inicio' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Salir' }));
  expect(await screen.findByText('Otra pantalla')).toBeInTheDocument();
  reopen();
  expect(await height()).toHaveValue(172);
});
