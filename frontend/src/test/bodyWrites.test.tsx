import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import toast, { Toaster } from 'react-hot-toast';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AxiosError } from 'axios';

const account = vi.hoisted(() => ({ name: 'leo@test' }));
vi.mock('../api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), delete: vi.fn() },
  memoryToken: 'token',
}));
vi.mock('../lib/workout/accountIdentity', () => ({
  getWorkoutAccount: () => account.name,
  getWorkoutAccountRevision: () => account.name,
}));

import api from '../api/client';
import { writeDay } from '../lib/bodyWrites';
import { useCalendarEntries } from '../hooks/useCalendarEntries';
import { weeklyMetricQuery } from '../lib/queries';

const DAY = '2026-12-23';
const post = vi.mocked(api.post);
const none = { weight: null, steps: null };
let client: QueryClient;
const save = (from: number | null, to: number | null) =>
  act(async () =>
    writeDay(client, DAY, { ...none, weight: from }, { ...none, weight: to }, `Peso: ${to} kg`),
  );

function Shown() {
  return <p data-testid="day">{useCalendarEntries('weight').data?.get(DAY) ?? 'nada'}</p>;
}
const shown = () => screen.getByTestId('day').textContent;
/** Answers that come when told, in the order they were asked. */
function server() {
  const answers: { ok: (v: unknown) => void; no: (e: unknown) => void }[] = [];
  post.mockImplementation(() => new Promise((ok, no) => answers.push({ ok, no })) as never);
  return {
    ok: (i: number) => act(async () => answers[i].ok({ data: {} })),
    no: (i: number, e: unknown) => act(async () => answers[i].no(e)),
  };
}
const week = (weight: number | null) => [
  {
    weekStart: '2026-12-21',
    average: 80,
    delta: null,
    entries: 1,
    days: [80, null, weight, null, null, null, null],
  },
];

beforeEach(() => {
  account.name = 'leo@test';
  localStorage.clear();
  client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(weeklyMetricQuery('weight').queryKey, week(null) as never);
  vi.mocked(api.get).mockImplementation(() => new Promise(() => {}));
  render(
    <QueryClientProvider client={client}>
      <Shown />
      <Toaster />
    </QueryClientProvider>,
  );
});
afterEach(() => {
  act(() => toast.remove());
  cleanup();
  vi.resetAllMocks();
});

it('shows the figure from the tap, and the last one written is the last to arrive', async () => {
  const answers = server();
  await save(null, 79);
  await save(79, 78);
  expect(shown()).toBe('78');
  expect(post).toHaveBeenCalledTimes(1);
  await answers.ok(0);
  expect(shown()).toBe('78');
  expect(post).toHaveBeenLastCalledWith('/weights', { date: DAY, weight: 78 });
  await answers.ok(1);
  expect(shown()).toBe('78');
});

it('refused, goes back to what there was and can be sent again', async () => {
  const answers = server();
  await save(null, 79);
  await answers.no(0, { response: { status: 500 } });
  expect(shown()).toBe('nada');
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Reintentar' })));
  expect(shown()).toBe('79');
  expect(post).toHaveBeenCalledTimes(2);
  await answers.ok(1);
});

it('taken back before the answer, waits for it and then deletes', async () => {
  vi.mocked(api.delete).mockResolvedValue({});
  const answers = server();
  await save(null, 79);
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Deshacer' })));
  expect(shown()).toBe('nada');
  expect(api.delete).not.toHaveBeenCalled();
  await answers.ok(0);
  expect(api.delete).toHaveBeenCalledExactlyOnceWith(`/weights/${DAY}`);
  expect(shown()).toBe('nada');
});

it('without a network waits on the device, and still counts', async () => {
  const answers = server();
  await save(null, 79);
  await answers.no(0, new AxiosError('Network Error', 'ERR_NETWORK'));
  expect(shown()).toBe('79');
  expect(localStorage.getItem('ascension_pending_writes:leo%40test')).toContain('79');
});

it('what waited its turn is never sent with the session of another account', async () => {
  const answers = server();
  await save(null, 79);
  await save(79, 78);
  account.name = 'mia@test';
  await answers.ok(0);
  expect(post).toHaveBeenCalledTimes(1);
});
