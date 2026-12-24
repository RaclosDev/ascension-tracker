import { beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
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
  vi.clearAllMocks();
  server = {
    startWeight: 80,
    goalWeight: 75,
    weeklyGoal: 0.5,
    startDate: '2026-11-01',
    kcal: 2000,
    macroStrategy: 'BALANCED',
    age: 30,
    heightCm: 180,
    sex: 'M',
    activityFactor: 1.2,
    appModules: 'FULL',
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

const open = (section: string) => {
  window.history.replaceState(null, '', `/settings?section=${section}`);
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <BrowserRouter>
        <SettingsPage />
      </BrowserRouter>
    </QueryClientProvider>,
  );
};
const save = (name: string) =>
  act(async () => fireEvent.click(screen.getByRole('button', { name })));
const elsewhere = { goalWeight: 88, weeklyGoal: 0.2, startDate: '2026-12-20', startWeight: 84 };

it('changing the modules sends nothing else', async () => {
  open('modules');
  await waitFor(() => expect(screen.getByRole('radio', { name: /Todo/ })).toBeChecked());
  Object.assign(server, elsewhere, { kcal: 2900 });
  await act(async () => fireEvent.click(screen.getByRole('radio', { name: /Solo entreno/ })));
  expect(api.put).toHaveBeenCalledWith('/settings', { appModules: 'TRAINING' });
  expect(server).toMatchObject({ ...elsewhere, kcal: 2900 });
});

it('the personal data keeps the goal and the calories saved on another device', async () => {
  open('personal');
  fireEvent.change(await screen.findByLabelText(/altura/i), { target: { value: '181' } });
  Object.assign(server, elsewhere, { kcal: 2900 });
  await save('Guardar cambios');
  expect(api.put).toHaveBeenCalledWith('/settings', { heightCm: 181 });
  expect(server).toMatchObject({ ...elsewhere, kcal: 2900 });
});

it('the macros keep the goal saved on another device', async () => {
  open('macros');
  await screen.findByLabelText(/calor/i);
  // The editor is mounted again once it is known that no coach sets the macros.
  await waitFor(() => {
    const kcal = screen.getByLabelText(/calor/i);
    fireEvent.change(kcal, { target: { value: '2300' } });
    fireEvent.blur(kcal);
    expect(screen.getByRole('button', { name: 'Guardar macros' })).toBeEnabled();
  });
  Object.assign(server, elsewhere);
  await save('Guardar macros');
  expect(api.put).toHaveBeenCalledWith('/settings', { macroStrategy: 'BALANCED', kcal: 2300 });
  expect(server).toMatchObject(elsewhere);
});

it('a sex shown but never saved goes with the first save', async () => {
  delete server.sex;
  open('personal');
  fireEvent.change(await screen.findByLabelText(/edad/i), { target: { value: '31' } });
  await save('Guardar cambios');
  expect(api.put).toHaveBeenCalledWith('/settings', { age: 31, sex: 'M' });
});

it('the steps of the weight plan are saved with its calories, and go with a plan without them', async () => {
  const apply = async () => {
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Aplicar calorías a macros' })).toBeEnabled(),
    );
    await save('Aplicar calorías a macros');
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Guardar macros' })).toBeEnabled(),
    );
    await save('Guardar macros');
  };
  open('plan');
  fireEvent.change(await screen.findByLabelText('Pasos diarios'), { target: { value: '3000' } });
  await apply();
  expect(api.put).toHaveBeenLastCalledWith(
    '/settings',
    expect.objectContaining({ stepGoal: 3000 }),
  );
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Guardar macros' })).toBeDisabled(),
  );

  cleanup();
  open('plan');
  fireEvent.change(await screen.findByLabelText(/^Reparto del déficit/), {
    target: { value: '0' },
  });
  await apply();
  expect(api.put).toHaveBeenLastCalledWith('/settings', expect.objectContaining({ stepGoal: 0 }));
});

it('a server that does not know the steps yet still saves the rest', async () => {
  vi.mocked(api.put).mockImplementation(async (_url, body) => {
    const known = { ...(body as Record<string, unknown>) };
    delete known.stepGoal;
    Object.assign(server, known);
    return { data: server };
  });
  open('plan');
  await screen.findByLabelText('Pasos diarios');
  await save('Aplicar calorías a macros');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Guardar macros' })).toBeEnabled());
  await save('Guardar macros');
  expect(server.kcal).not.toBe(2000);
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Guardar macros' })).toBeDisabled(),
  );
});

it('the own step goal can still be taken away while a coach sets what is eaten', async () => {
  server.stepGoal = 8000;
  const day = { kcal: 2200, protein: 160, carbs: 220, fat: 75 };
  const plan = { id: 'p', coach: {}, training: day, rest: day, notes: null, meals: [] };
  const get = vi.mocked(api.get).getMockImplementation()!;
  vi.mocked(api.get).mockImplementation(async (url, ...rest) => {
    if (url === '/coaching/nutrition-plan') return { data: plan };
    if (url.startsWith('/weights')) return { data: { currentWeight: 80 } };
    return get(url, ...rest);
  });
  open('plan');
  const steps = await screen.findByLabelText('Pasos diarios');
  expect(steps).toHaveValue('8.000');
  fireEvent.change(steps, { target: { value: '' } });
  await save('Guardar cambios');
  expect(api.put).toHaveBeenCalledWith('/settings', { stepGoal: 0 });
});
