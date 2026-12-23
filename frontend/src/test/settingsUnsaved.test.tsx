import { beforeEach, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';

vi.mock('../api/client', () => ({
  default: { get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() },
}));
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { email: 'a@test' }, logout: vi.fn() }),
}));

import api from '../api/client';
import SettingsPage from '../pages/SettingsPage';

let server: Record<string, unknown>;

beforeEach(() => {
  server = {
    startWeight: 80,
    goalWeight: 75,
    weeklyGoal: 0.5,
    startDate: '2026-11-01',
    kcal: 2000,
    macroStrategy: 'CUSTOM_PCT',
    customProteinPct: 30,
    customFatPct: 30,
    customCarbsPct: 40,
    age: 30,
    heightCm: 180,
    sex: 'M',
    activityFactor: 1.2,
  };
  vi.mocked(api.get).mockImplementation(async (url) => {
    if (url === '/settings') return { data: { ...server } };
    if (url.startsWith('/weights')) return { data: [] };
    return { data: null };
  });
  // As the server does: what does not come stays as it was.
  vi.mocked(api.put).mockImplementation(async (_url, body) => {
    Object.assign(
      server,
      Object.fromEntries(Object.entries(body as object).filter(([, value]) => value != null)),
    );
    return { data: server };
  });
});

it('saving the macros leaves alone what is half typed in the personal data', async () => {
  window.history.replaceState(null, '', '/settings?section=personal');
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <BrowserRouter>
        <SettingsPage />
      </BrowserRouter>
    </QueryClientProvider>,
  );
  const go = (name: RegExp) => fireEvent.click(screen.getByRole('link', { name }));
  const age = () => screen.findByLabelText(/edad/i);
  const start = () => screen.findByLabelText(/peso inicial/i);
  fireEvent.change(await age(), { target: { value: '41' } });
  fireEvent.change(await start(), { target: { value: '9' } });

  go(/^macros/i);
  const kcal = await screen.findByLabelText(/calor/i);
  fireEvent.change(kcal, { target: { value: '2300' } });
  fireEvent.blur(kcal);
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Guardar macros' })));
  await waitFor(() => expect(server.kcal).toBe(2300));
  expect(server).toMatchObject({ startWeight: 80, age: 30 });
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Guardar macros' })).toBeDisabled(),
  );

  go(/^datos personales/i);
  expect(await age()).toHaveValue(41);
  expect(await start()).toHaveValue('9');
  fireEvent.change(await start(), { target: { value: '81,0' } });
  await act(async () => fireEvent.click(screen.getByRole('button', { name: /guardar cambios/i })));
  await waitFor(() => expect(server).toMatchObject({ startWeight: 81, age: 41, kcal: 2300 }));
  await waitFor(() =>
    expect(screen.getByRole('button', { name: /guardar cambios/i })).toBeDisabled(),
  );
});
