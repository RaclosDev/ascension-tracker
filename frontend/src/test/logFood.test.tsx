import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import toast, { Toaster } from 'react-hot-toast';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AxiosError } from 'axios';

const account = vi.hoisted(() => ({ name: 'leo@test' }));
vi.mock('../api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
  memoryToken: 'token',
}));
vi.mock('../lib/workout/accountIdentity', () => ({
  getWorkoutAccount: () => account.name,
  getWorkoutAccountRevision: () => account.name,
}));

import api from '../api/client';
import { foodSaved } from '../lib/nutrition/invalidateDiary';
import {
  changeFood,
  logFood,
  logFoods,
  takeOut,
  useSavedFood,
  useUnconfirmedFood,
} from '../lib/nutrition/logFood';
import { correct, flushPendingWrites } from '../lib/pendingWrites';
import { nutritionDayQuery, todayNutritionQuery } from '../lib/queries';

const DAY = '2026-12-23';
const entry = { date: DAY, product: 'Avena', kcal: 222 };
const post = vi.mocked(api.post);
const key = (call: number) =>
  (post.mock.calls[call][2] as { headers: Record<string, string> }).headers['Idempotency-Key'];

function Diary() {
  return (
    <>
      <ul>
        {useUnconfirmedFood(DAY).map((log) => (
          <li key={log.pending}>{`${log.product} ${log.sending ? 'va' : 'espera'}`}</li>
        ))}
      </ul>
      <Toaster />
    </>
  );
}
/** An answer that comes when told. */
function answer() {
  let resolve!: (value: unknown) => void;
  let reject!: (reason: unknown) => void;
  post.mockImplementationOnce(
    () => new Promise((yes, no) => ((resolve = yes as typeof resolve), (reject = no))) as never,
  );
  return {
    resolve: (value: unknown) => act(async () => resolve(value)),
    reject: (reason: unknown) => act(async () => reject(reason)),
  };
}

beforeEach(() => {
  account.name = 'leo@test';
  localStorage.clear();
  render(<Diary />);
});
afterEach(() => {
  act(() => toast.remove());
  cleanup();
  vi.resetAllMocks();
});

it('is in the diary from the tap, and gives way to what the server saved', async () => {
  const refresh = vi.fn();
  const server = answer();
  act(() => logFood(entry, 'Avena · Desayuno', refresh));
  expect(screen.getByText('Avena va')).toBeInTheDocument();
  await server.resolve({ data: { id: 5, ...entry } });
  expect(screen.queryByText('Avena va')).toBeNull();
  expect(refresh).toHaveBeenCalledExactlyOnceWith([{ id: 5, ...entry }]);
});

it('refused, goes away saying why and is sent again under the same key', async () => {
  const server = answer();
  act(() => logFood(entry, 'Avena · Desayuno'));
  await server.reject({ response: { status: 400, data: { error: 'Nombre demasiado largo' } } });
  expect(screen.queryByText('Avena va')).toBeNull();
  expect(await screen.findByText('Nombre demasiado largo')).toBeInTheDocument();

  post.mockResolvedValueOnce({ data: { id: 5, ...entry } });
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Reintentar' })));
  expect(post).toHaveBeenCalledTimes(2);
  expect(key(1)).toBe(key(0));
});

it('without an answer waits on the device, once', async () => {
  const server = answer();
  act(() => logFood(entry, 'Avena · Desayuno'));
  await server.reject(new AxiosError('Network Error', 'ERR_NETWORK'));
  expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Avena espera']);
});

it('taken back before the answer, is deleted when it comes', async () => {
  const server = answer();
  act(() => logFood(entry, 'Avena · Desayuno'));
  fireEvent.click(await screen.findByRole('button', { name: 'Deshacer' }));
  expect(screen.queryByText('Avena va')).toBeNull();
  await server.resolve({ data: { id: 5, ...entry } });
  await waitFor(() => expect(api.delete).toHaveBeenCalledExactlyOnceWith('/nutrition/logs/5'));
});

it('taken back half way, nothing is left to do once the app is closed', async () => {
  post.mockResolvedValueOnce({ data: { id: 6, ...entry } });
  answer();
  await act(async () => logFoods([entry, { ...entry, product: 'Té' }], '2 alimentos copiados'));
  vi.mocked(api.delete).mockReturnValue(new Promise(() => {}));
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Deshacer' })));
  expect(JSON.parse(localStorage.getItem('ascension_pending_writes:leo%40test')!)).toMatchObject([
    { body: { product: 'Té' }, undone: true },
    { method: 'delete', body: { id: 6 } },
  ]);
});

it('with another account in, a notice of the one before does nothing', async () => {
  post.mockResolvedValueOnce({ data: { id: 5, ...entry } });
  await act(async () => logFood(entry, 'Avena · Desayuno'));
  account.name = 'mia@test';
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Deshacer' })));
  expect(api.delete).not.toHaveBeenCalled();
});

it('taken back once saved, without a network, waits to be deleted and is out of the diary', async () => {
  const saved = { id: 5, ...entry };
  post.mockResolvedValueOnce({ data: saved });
  vi.mocked(api.delete).mockRejectedValueOnce(new AxiosError('Network Error', 'ERR_NETWORK'));
  await act(async () => logFood(entry, 'Avena · Desayuno'));
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Deshacer' })));
  const mine = [saved];
  expect(renderHook(() => useSavedFood(mine)).result.current).toEqual([]);

  vi.mocked(api.delete).mockResolvedValueOnce({});
  const client = new QueryClient();
  client.setQueryData(todayNutritionQuery(DAY).queryKey, { eaten: 322, target: 2000, foods: mine });
  await act(() => flushPendingWrites(client));
  expect(client.getQueryData(todayNutritionQuery(DAY).queryKey)?.eaten).toBe(100);
  expect(api.delete).toHaveBeenCalledTimes(2);
});

it('does not follow to another account, not even when it fails', async () => {
  const refresh = vi.fn();
  const server = answer();
  act(() => logFood(entry, 'Avena · Desayuno', refresh));
  account.name = 'mia@test';
  cleanup();
  render(<Diary />);
  expect(screen.queryByText('Avena va')).toBeNull();
  await server.reject(new AxiosError('Network Error', 'ERR_NETWORK'));
  expect(screen.queryByRole('listitem')).toBeNull();
  expect(Object.keys(localStorage)).toEqual(['ascension_pending_writes:leo%40test']);
  expect(refresh).not.toHaveBeenCalled();
});

it('counts once what was saved, even if the day already had it', () => {
  const client = new QueryClient();
  const day = nutritionDayQuery(DAY).queryKey;
  const today = todayNutritionQuery(DAY).queryKey;
  client.setQueryData(day, { foodLogs: [], macros: {} as never, meals: [] });
  client.setQueryData(today, { eaten: 100, target: 2000, foods: [{ id: 1, kcal: 100 }] });
  const saved = { id: 5, ...entry } as never;
  foodSaved(client)([saved]);
  foodSaved(client)([saved]);
  expect(client.getQueryData(day)?.foodLogs).toHaveLength(1);
  expect(client.getQueryData(today)?.eaten).toBe(322);
});

const noAnswer = () => new AxiosError('timeout', 'ECONNABORTED');

it('saved with its answer lost, is counted once when the diary is read again', async () => {
  const server = answer();
  act(() => logFood(entry, 'Avena · Desayuno'));
  await server.reject(noAnswer());
  const saved = [{ clientKey: key(0) }];
  expect(renderHook(() => useUnconfirmedFood(DAY, saved)).result.current).toEqual([]);
  expect(renderHook(() => useUnconfirmedFood(DAY)).result.current).toHaveLength(1);
});

it('taken back and its answer lost, is found by its key and deleted, and does not show meanwhile', async () => {
  const server = answer();
  act(() => logFood(entry, 'Avena · Desayuno'));
  const id = key(0);
  fireEvent.click(await screen.findByRole('button', { name: 'Deshacer' }));
  await server.reject(noAnswer());
  expect(screen.queryByRole('listitem')).toBeNull();
  const saved = [{ clientKey: id }];
  expect(renderHook(() => useSavedFood(saved)).result.current).toEqual([]);

  post.mockResolvedValueOnce({ data: { id: 5, ...entry } });
  await act(() => flushPendingWrites(new QueryClient()));
  expect(key(1)).toBe(id);
  expect(api.delete).toHaveBeenCalledExactlyOnceWith('/nutrition/logs/5');
});

const waits = () => JSON.parse(localStorage.getItem('ascension_pending_writes:leo%40test') ?? '[]');
const lost = async () => {
  const server = answer();
  act(() => logFood(entry, 'Avena · Desayuno'));
  await server.reject(noAnswer());
  act(() => toast.remove());
  return key(0);
};
const put = () => vi.mocked(api.put);

it('corrected while it waits, goes under the same key as it was and then as it is now', async () => {
  const id = await lost();
  act(() => void correct(id, { quantity: 2, kcal: 444 }));
  const row = () => renderHook(() => useUnconfirmedFood(DAY)).result.current;
  expect(row()).toMatchObject([{ product: 'Avena', kcal: 444, pending: id }]);
  // The first one did arrive: read again, it shows as it was corrected.
  const saved = [{ id: 5, kcal: 222, clientKey: id }];
  expect(renderHook(() => useSavedFood(saved)).result.current).toMatchObject([{ kcal: 444 }]);

  post.mockResolvedValue({ data: { id: 5, ...entry, clientKey: id } });
  put().mockRejectedValueOnce(noAnswer());
  await act(() => flushPendingWrites(new QueryClient()));
  expect(row()).toMatchObject([{ kcal: 444 }]);

  put().mockResolvedValueOnce({ data: { id: 5, ...entry, kcal: 444 } });
  const client = new QueryClient();
  const day = nutritionDayQuery(DAY).queryKey;
  client.setQueryData(day, { foodLogs: [], macros: {} as never, meals: [] });
  await act(() => flushPendingWrites(client));
  expect(new Set(post.mock.calls.map(([, body]) => JSON.stringify(body))).size).toBe(1);
  expect(new Set([0, 1, 2].map(key))).toEqual(new Set([id]));
  expect(put()).toHaveBeenLastCalledWith(
    '/nutrition/logs/5',
    expect.objectContaining({ id: 5, quantity: 2, kcal: 444 }),
  );
  expect(client.getQueryData(day)?.foodLogs).toMatchObject([{ id: 5, kcal: 444 }]);
  expect(waits()).toEqual([]);
});

it('corrected while it is being sent, and again while the correction is, the last one stays', async () => {
  const id = await lost();
  const server = answer();
  let changed!: (value: unknown) => void;
  put()
    .mockImplementationOnce(() => new Promise((ok) => (changed = ok)) as never)
    .mockResolvedValueOnce({ data: { id: 5, ...entry, kcal: 444 } });
  const flushing = flushPendingWrites(new QueryClient());
  act(() => void correct(id, { kcal: 333 }));
  await server.resolve({ data: { id: 5, ...entry } });
  act(() => void correct(id, { kcal: 444 }));
  await act(async () => changed({ data: { id: 5, ...entry, kcal: 333 } }));
  await act(() => flushing);
  expect(put().mock.calls.map(([, body]) => (body as typeof entry).kcal)).toEqual([333, 444]);
  expect(waits()).toEqual([]);
  expect(correct(id, { kcal: 1 })).toBe(false);
});

it('changed from the saved one, an older correction still waiting does not come after', async () => {
  const id = await lost();
  act(() => void correct(id, { kcal: 333 }));
  put().mockResolvedValueOnce({ data: {} });
  const food = { id: 5, ...entry, kcal: 444, clientKey: id } as never;
  await act(async () => void (await changeFood(new QueryClient(), food)));
  expect(waits()).toEqual([]);
  expect(put()).toHaveBeenCalledTimes(1);
});

it('corrected and deleted from another device meanwhile, waits no more', async () => {
  const id = await lost();
  act(() => void correct(id, { kcal: 333 }));
  post.mockResolvedValueOnce({ data: { id: 5, ...entry } });
  put().mockRejectedValueOnce(
    new AxiosError('no', 'ERR_BAD_REQUEST', undefined, undefined, { status: 404 } as never),
  );
  await act(() => flushPendingWrites(new QueryClient()));
  expect(waits()).toEqual([]);
});

it.each(['once deleted', 'while it is being deleted'])(
  'taken out while waiting, «Deshacer» %s writes it down again',
  async (when) => {
    const id = await lost();
    act(() => takeOut({ ...entry, pending: id } as never));
    post.mockResolvedValueOnce({ data: { id: 5, ...entry } });
    let deleted!: (value: unknown) => void;
    vi.mocked(api.delete).mockImplementationOnce(() => new Promise((ok) => (deleted = ok)));
    let flushing!: Promise<void>;
    await act(async () => void (flushing = flushPendingWrites(new QueryClient())));
    expect(api.delete).toHaveBeenCalledTimes(1);
    const end = () => act(async () => (deleted({}), await flushing));
    if (when === 'once deleted') await end();
    post.mockResolvedValueOnce({ data: { id: 6, ...entry } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Deshacer' })));
    if (when !== 'once deleted') await end();
    expect(post).toHaveBeenCalledTimes(3);
    expect(key(2)).not.toBe(id);
    expect(screen.getByText('Alimento restaurado')).toBeInTheDocument();
    expect(waits()).toEqual([]);
  },
);

it('taken out while waiting and wanted back before it is sent, goes on waiting', async () => {
  const id = await lost();
  act(() => takeOut({ ...entry, pending: id } as never));
  expect(screen.queryByRole('listitem')).toBeNull();
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Deshacer' })));
  expect(screen.getByText('Avena espera')).toBeInTheDocument();
  expect(waits()).toHaveLength(1);
});

it('a correction that arrives late says when it was made, not to replace a newer one', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    vi.setSystemTime('2026-12-23T10:00:00Z');
    const id = await lost();
    vi.setSystemTime('2026-12-23T11:00:00Z');
    act(() => void correct(id, { kcal: 333 }));
    vi.setSystemTime('2026-12-23T12:00:00Z');
    post.mockResolvedValueOnce({ data: { id: 77, ...entry } });
    put().mockResolvedValueOnce({ data: { id: 77, ...entry, kcal: 600 } });
    await act(() => flushPendingWrites(new QueryClient()));
    // An hour, less the margin; the food itself is told apart by its key.
    expect(put().mock.calls[0][0]).toBe('/nutrition/logs/77?ago=3540');
    expect(waits()).toEqual([]);
  } finally {
    vi.useRealTimers();
  }
});
