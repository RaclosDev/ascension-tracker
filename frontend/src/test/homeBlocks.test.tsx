import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../api/client', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

import api from '../api/client';
import DashboardPage from '../pages/DashboardPage';
import TrackingMetricPage from '../pages/TrackingMetricPage';
import { weeklyPace, weighInStreak, weightWeeks } from '../lib/weightFacts';
import { addDaysToDateString, getLocalDateString } from '../utils/dateHelper';
import { SETTINGS_FIXTURE } from '../../tests/helpers/fixtures';

const today = getLocalDateString();
const ago = (days: number) => addDaysToDateString(today, -days);
/** Loses half a kilo a week. */
const LOSING = [
  { date: ago(14), weight: 81.4 },
  { date: ago(7), weight: 80.9 },
  { date: ago(0), weight: 80.4 },
];
const refused = () => Object.assign(new Error('500'), { response: { status: 500 } });

type Answer = unknown | Error;
let answers: Record<string, Answer>;
let client: QueryClient;

const coach = (setup: object) => [
  {
    linkId: 'l1',
    coach: { name: 'Marta Ruiz', email: 'm@test' },
    permissions: { training: true, nutrition: true, body: true },
    setup: { services: { training: true, nutrition: true, progress: true }, ...setup },
  },
];
const show = (page = <DashboardPage />, retry: boolean | number = false) => {
  client = new QueryClient({ defaultOptions: { queries: { retry, retryDelay: 60_000 } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>{page}</MemoryRouter>
    </QueryClientProvider>,
  );
};

beforeEach(() => {
  localStorage.clear();
  answers = {
    '/settings': { ...SETTINGS_FIXTURE, appModules: 'FULL', weeklyGoal: 0.5 },
    '/weights': LOSING,
    '/nutrition/macros': { kcal: 2000 },
  };
  vi.mocked(api.get).mockImplementation(async (url: string) => {
    const known = Object.keys(answers)
      .filter((path) => url.split('?')[0] === path)
      .at(0);
    const answer = known ? answers[known] : [];
    if (answer instanceof Error) throw answer;
    return { data: answer };
  });
});
afterEach(() => {
  cleanup();
  client?.clear();
  vi.useRealTimers();
  vi.clearAllMocks();
});

it.each([
  [
    'sin semanas suficientes proyecta con la meta semanal',
    LOSING.slice(2),
    /Proyectado a 0,5 kg/,
    true,
  ],
  [
    'alejándose de la meta dice hacia dónde va',
    [...LOSING].reverse(),
    /Proyectado a \+0,5 kg/,
    false,
  ],
])('%s', async (_, weights, pace, dated) => {
  answers['/weights'] = weights.map(({ weight }, i) => ({
    date: ago(7 * (weights.length - 1 - i)),
    weight,
  }));
  show();
  const goal = await screen.findByRole('region', { name: 'Meta' });
  expect(goal).toHaveTextContent(pace);
  expect(/\d{1,2} \w{3}/.test(goal.textContent!.split('faltan')[1])).toBe(dated);
});

it('las cifras del Inicio salen de los pesajes, sin pedir el resumen ni las semanas', async () => {
  show();
  expect(await screen.findByRole('region', { name: 'Peso de hoy' })).toHaveTextContent('80,4');
  expect(screen.getByRole('region', { name: 'Meta' })).toHaveTextContent('faltan 2,4 kg');
  const asked = vi.mocked(api.get).mock.calls.map(([url]) => String(url));
  expect(asked.some((url) => /^\/weights\/(dashboard|weekly)/.test(url))).toBe(false);
});

it('si fallan los pesajes, comida y entreno salen ya y sus tarjetas lo dicen', async () => {
  answers['/weights'] = refused();
  show(undefined, 1);
  expect(await screen.findByRole('region', { name: 'Hoy' })).toHaveTextContent('Comidas');
  expect(screen.getByRole('status', { name: 'Cargando el peso' })).toBeInTheDocument();
  cleanup();
  show();
  expect(await screen.findByRole('alert')).toHaveTextContent('No se han podido cargar tus pesos');
  answers['/weights'] = LOSING;
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect(await screen.findByRole('region', { name: 'Peso de hoy' })).toHaveTextContent('80,4');
});

it('lo que no se ha podido cargar no se inventa: ni «Libre» ni 0 pasos', async () => {
  answers['/coaching/today'] = refused();
  answers['/steps/weekly'] = refused();
  answers['/coaching/coaches'] = coach({ stepGoal: 9000 });
  show();
  const day = await screen.findByRole('region', { name: 'Hoy' });
  await waitFor(() => expect(day).toHaveTextContent('No se ha podido cargar'));
  expect(day).not.toHaveTextContent('Libre');
  expect(day).toHaveTextContent('— de 9.000');
  answers['/coaching/today'] = [];
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  await waitFor(() => expect(day).toHaveTextContent('Sin sesión programada'));
});

it('los pasos del plan propio son el objetivo, salvo que un entrenador pida otros', async () => {
  answers['/settings'] = { ...(answers['/settings'] as object), stepGoal: 7500 };
  answers['/coaching/coaches'] = coach({});
  show();
  await waitFor(() =>
    expect(screen.getByRole('region', { name: 'Hoy' })).toHaveTextContent('0 de 7.500'),
  );
  cleanup();
  answers['/coaching/coaches'] = coach({ stepGoal: 9000 });
  show();
  await waitFor(() =>
    expect(screen.getByRole('region', { name: 'Hoy' })).toHaveTextContent('0 de 9.000'),
  );
  cleanup();
  // Whether a coach asks for others is not known: theirs would be the one to follow.
  answers['/coaching/coaches'] = refused();
  show();
  const day = await screen.findByRole('region', { name: 'Hoy' });
  await waitFor(() => expect(client.getQueryState(['settings'])?.status).toBe('success'));
  expect(day).not.toHaveTextContent('Pasos');
});

it('sin pasos en el plan no hay fila de pasos', async () => {
  answers['/settings'] = { ...(answers['/settings'] as object), stepGoal: 0 };
  show();
  const day = await screen.findByRole('region', { name: 'Hoy' });
  expect(day).toHaveTextContent('Entreno');
  expect(day).not.toHaveTextContent('Pasos');
});

it('la meta del entrenador empieza donde se fijó, lo dice y tiene fecha aunque la propia vaya al revés', async () => {
  answers['/settings'] = { ...(answers['/settings'] as object), startWeight: 72, goalWeight: 85 };
  answers['/coaching/coaches'] = coach({ goalWeight: 74.5, goalStart: 82.4 });
  show();
  const goal = await screen.findByRole('region', { name: 'Meta' });
  expect(goal).toHaveTextContent('Marta Ruiz ha fijado 74,5 kg como objetivo contigo');
  expect(goal).toHaveTextContent(/25 % · faltan 5,9 kg · \d+ \p{L}+/u);
  expect(goal).not.toHaveTextContent('Meta alcanzada');
});

it('una meta de subir ya superada sigue alcanzada', async () => {
  answers['/settings'] = { ...(answers['/settings'] as object), startWeight: 72, goalWeight: 74.5 };
  show();
  expect(await screen.findByRole('region', { name: 'Meta' })).toHaveTextContent('Meta alcanzada');
});

it('sin ningún pesaje no enseña como de hoy el peso del registro', async () => {
  answers['/weights'] = [];
  show();
  const card = await screen.findByRole('region', { name: 'Peso de hoy' });
  expect(card).toHaveTextContent('—kg');
  expect(card).not.toHaveTextContent('85');
  fireEvent.click(screen.getByRole('button', { name: 'Registrar peso' }));
  expect(screen.getByLabelText('Peso de hoy en kilogramos')).toHaveValue('');
});

it('los pasos escritos sin guardar siguen en su día al pasar la medianoche', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date(2026, 10, 27, 23, 59, 50));
  show(<TrackingMetricPage metric="steps" />);
  const field = () => screen.getByRole('textbox');
  await waitFor(() => expect(screen.getByRole('textbox').closest('[inert]')).toBeNull());
  fireEvent.change(field(), { target: { value: '8432' } });
  act(() => void vi.advanceTimersByTime(12_000));
  expect(field()).toHaveValue('8432');
  expect(screen.getByRole('heading', { name: 'Viernes 27 de noviembre' })).toBeInTheDocument();
  fireEvent.change(field(), { target: { value: '' } });
  expect(screen.getByRole('heading', { name: 'Sábado 28 de noviembre' })).toBeInTheDocument();
});

it('racha y ritmo cuentan como en el servidor', () => {
  expect(weighInStreak([{ date: ago(2), weight: 80 }], today)).toBe(0);
  expect(
    weighInStreak(
      [1, 2, 3].map((n) => ({ date: ago(n), weight: 80 })),
      today,
    ),
  ).toBe(3);
  const weeks = weightWeeks([
    { date: '2026-10-05', weight: 90 },
    { date: '2026-12-14', weight: 85 },
    { date: '2026-12-21', weight: 84 },
    { date: '2026-12-27', weight: 85 },
  ]);
  expect(weeks.map((w) => [w.average, w.delta])).toEqual([
    [90, null],
    [85, null],
    [84.5, -0.5],
  ]);
  expect(weeklyPace(weeks)).toBeCloseTo(-0.5);
  expect(weeklyPace(weeks.slice(0, 1))).toBe(0);
});
