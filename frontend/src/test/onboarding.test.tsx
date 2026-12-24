import { beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('../api/client', () => ({
  default: { get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() },
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ logout: vi.fn() }) }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

import api from '../api/client';
import OnboardingScreen from '../components/OnboardingScreen';
import { aboutYouErrors, heightInCm } from '../utils/aboutYou';
import { chooseOption } from './selectMenu';
import { clearSessionDrafts } from '../lib/sessionDrafts';
import { setWorkoutAccountIdentity } from '../lib/workout/accountIdentity';

const onComplete = vi.fn();
const press = (name: string | RegExp) =>
  act(async () => fireEvent.click(screen.getByRole('button', { name })));
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const open = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <OnboardingScreen onComplete={onComplete} />
    </QueryClientProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  clearSessionDrafts();
  sessionStorage.clear();
  localStorage.clear();
  window.history.replaceState(null, '');
  setWorkoutAccountIdentity('nueva@test');
  vi.mocked(api.get).mockResolvedValue({ data: null });
  vi.mocked(api.put).mockResolvedValue({ data: {} });
  vi.mocked(api.post).mockResolvedValue({ data: {} });
  open();
});

async function aboutYou() {
  await press('Continuar');
  type('Edad', '30');
  type('Altura (cm)', '180');
  type('Peso inicial (kg)', '80');
  type('Peso objetivo (kg)', '76');
}

it('stops at the figure that is wrong and takes a height in metres', async () => {
  await aboutYou();
  type('Edad', '5');
  type('Altura (cm)', '1,78');
  await press('Continuar');
  expect(screen.getByLabelText('Edad')).toBeInvalid();
  expect(screen.getByText('Entre 14 y 100 años')).toBeInTheDocument();
  expect(screen.getByLabelText('Altura (cm)')).toBeValid();
  expect(screen.getByLabelText('Altura (cm)')).toHaveValue('178');

  type('Edad', '30');
  expect(screen.getByLabelText('Edad')).toBeValid();
  await press('Continuar');
  expect(screen.getByRole('radio', { name: /Por defecto/ })).toBeChecked();
});

it('finishes on a second try after one of the meals failed, and keeps the grams typed', async () => {
  const meals: string[] = [];
  let down = true;
  vi.mocked(api.post).mockImplementation(async (_url, body) => {
    const { name } = body as { name: string };
    if (meals.includes(name)) throw { response: { status: 400 } };
    if (name === 'Comida 3' && down) throw { response: { status: 500 } };
    meals.push(name);
    return { data: {} };
  });
  vi.mocked(api.get).mockImplementation(async (url) => ({
    data: url === '/nutrition/meals' ? meals.map((name) => ({ name })) : null,
  }));
  vi.spyOn(console, 'error').mockImplementation(() => {});

  await aboutYou();
  await press('Continuar');
  fireEvent.click(screen.getByRole('radio', { name: /Personalizado/ }));
  await press('Continuar');
  await press('Guardar y continuar');
  chooseOption(screen.getByLabelText('Modo de cálculo'), 'CUSTOM_GRAMS');
  await press('Finalizar y empezar');
  expect(screen.getByLabelText('Proteínas (g)')).toBeInvalid();
  expect(api.put).not.toHaveBeenCalled();

  type('Proteínas (g)', '170');
  type('Grasas (g)', '0');
  type('Hidratos (g)', '250');
  await press('Finalizar y empezar');
  expect(meals).toEqual(['Comida 1', 'Comida 2']);
  expect(onComplete).not.toHaveBeenCalled();
  expect(api.put).toHaveBeenLastCalledWith(
    '/settings',
    expect.objectContaining({ customProteinGrams: 170, customFatGrams: 0, kcal: 1680 }),
  );

  down = false;
  await press('Finalizar y empezar');
  await waitFor(() => expect(onComplete).toHaveBeenCalled());
  expect(meals).toEqual(['Comida 1', 'Comida 2', 'Comida 3']);
});

it('saves the steps the plan counts on, also after a reload', async () => {
  await aboutYou();
  await press('Continuar');
  await press('Continuar');
  type('Pasos diarios', '4000');
  await press('Guardar y continuar');
  cleanup();
  open();
  await press('Finalizar y empezar');
  await waitFor(() => expect(onComplete).toHaveBeenCalled());
  expect(api.put).toHaveBeenCalledWith('/settings', expect.objectContaining({ stepGoal: 4000 }));
});

const back = () =>
  act(async () => {
    const arrived = new Promise((resolve) =>
      window.addEventListener('popstate', resolve, { once: true }),
    );
    window.history.back();
    await arrived;
  });

it('saves the pace of the deadline that was chosen', async () => {
  await aboutYou();
  type('Peso inicial (kg)', '80,5');
  type('Peso objetivo (kg)', '85');
  await press('Continuar');
  await press('Continuar');
  type('Plazo (semanas)', '45');
  expect(screen.getByText(/0,1 kg\/semana/)).toBeInTheDocument();
  await press('Guardar y continuar');
  expect(screen.getByText(/tus \d\.\d{3} kcal/)).toBeInTheDocument();
  await press('Finalizar y empezar');
  await waitFor(() => expect(onComplete).toHaveBeenCalled());
  expect(api.put).toHaveBeenCalledWith('/settings', expect.objectContaining({ weeklyGoal: 0.1 }));
});

it('«Atrás» on the phone goes one step back, and a reload keeps what was answered', async () => {
  await aboutYou();
  await press('Continuar');
  expect(screen.getByRole('radio', { name: /Por defecto/ })).toBeInTheDocument();
  await back();
  expect(screen.getByLabelText('Edad')).toHaveValue(30);

  // A reload: nothing left in memory, only what the browser keeps for this tab.
  cleanup();
  clearSessionDrafts();
  open();
  expect(screen.getByLabelText('Edad')).toHaveValue(30);
  expect(screen.getByLabelText('Peso objetivo (kg)')).toHaveValue('76');
  await back();
  expect(screen.getByText('¿Quién eres?')).toBeInTheDocument();
});

it('leaves no health data behind once finished', async () => {
  await aboutYou();
  expect(JSON.stringify({ ...sessionStorage })).toContain('76');
  await press('Continuar');
  await press('Continuar');
  await press('Guardar y continuar');
  await press('Finalizar y empezar');
  await waitFor(() => expect(onComplete).toHaveBeenCalled());
  expect(Object.keys(sessionStorage).filter((key) => key.includes('onboarding'))).toEqual([]);
});

it('only the plan narrows the limits, and centimetres stay as they are', () => {
  const twelve = { age: '12', heightCm: '118', startWeight: '40', goalWeight: '40' };
  expect(aboutYouErrors(twelve, false)).toEqual({});
  expect(Object.keys(aboutYouErrors(twelve, true))).toEqual(['age', 'heightCm']);
  expect(['1.78', '2', '178', '17', ''].map(heightInCm)).toEqual(['178', '200', '178', '17', '']);
});
