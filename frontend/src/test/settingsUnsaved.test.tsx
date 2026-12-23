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
import { chooseOption } from './selectMenu';

let server: Record<string, unknown>;

beforeEach(() => {
  vi.clearAllMocks();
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

it('an empty macro is marked and not saved, and a zero stays a zero', async () => {
  Object.assign(server, {
    macroStrategy: 'CUSTOM_GRAMS',
    customProteinGrams: 150,
    customFatGrams: 60,
    customCarbsGrams: 200,
  });
  open('macros');
  const protein = await screen.findByLabelText(/Proteínas/);
  fireEvent.change(protein, { target: { value: '' } });
  await save('Guardar macros');
  expect(protein).toBeInvalid();
  expect(screen.getByText('Falta la cifra')).toBeInTheDocument();
  expect(api.put).not.toHaveBeenCalled();

  fireEvent.change(protein, { target: { value: '0' } });
  expect(protein).toBeValid();
  await save('Guardar macros');
  expect(server).toMatchObject({ customProteinGrams: 0, kcal: 1340 });
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Guardar macros' })).toBeDisabled(),
  );
  expect(protein).toHaveValue('0');
});

it('empty calories are not 2.000', async () => {
  open('macros');
  const kcal = await screen.findByLabelText(/calor/i);
  fireEvent.change(kcal, { target: { value: '' } });
  await save('Guardar macros');
  expect(kcal).toBeInvalid();
  expect(api.put).not.toHaveBeenCalled();
});

it('an emptied personal figure is not told as saved, and its mark goes once it is right', async () => {
  open('personal');
  const age = await screen.findByLabelText(/edad/i);
  const goal = await screen.findByLabelText(/peso objetivo/i);
  fireEvent.change(age, { target: { value: '' } });
  fireEvent.change(goal, { target: { value: '' } });
  await save('Guardar cambios');
  expect(age).toBeInvalid();
  expect(goal).toBeInvalid();
  expect(api.put).not.toHaveBeenCalled();

  fireEvent.change(age, { target: { value: '5' } });
  expect(screen.getByText('Entre 10 y 120')).toBeInTheDocument();
  fireEvent.change(age, { target: { value: '35' } });
  expect(age).toBeValid();
  fireEvent.change(goal, { target: { value: '74' } });
  await save('Guardar cambios');
  expect(server).toMatchObject({ age: 35, goalWeight: 74 });
});

it('lists only the sections of the modules in use, and a link still opens the others', async () => {
  server.appModules = 'TRAINING';
  open('theme');
  await waitFor(() => expect(screen.queryByRole('link', { name: 'Macros' })).toBeNull());
  expect(screen.queryByRole('link', { name: 'Plan de peso' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'Comidas' })).toBeNull();
  expect(screen.getByRole('link', { name: 'Módulos' })).toBeInTheDocument();
  cleanup();

  open('macros');
  expect(await screen.findByLabelText(/calor/i)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Macros' })).toHaveAttribute('aria-current', 'page');
});

it('saving what the server already had leaves nothing to save', async () => {
  window.history.replaceState(null, '', '/settings?section=macros');
  server.macroStrategy = 'BALANCED';
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <BrowserRouter>
        <SettingsPage />
      </BrowserRouter>
    </QueryClientProvider>,
  );
  const save = () => screen.getByRole('button', { name: 'Guardar macros' });
  const mode = await screen.findByLabelText(/modo de cálculo/i);
  chooseOption(mode, 'CUSTOM_GRAMS');
  fireEvent.change(await screen.findByLabelText(/proteínas/i), { target: { value: '' } });
  chooseOption(mode, 'BALANCED');
  await act(async () => fireEvent.click(save()));
  expect(api.put).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(save()).toBeDisabled());
});
