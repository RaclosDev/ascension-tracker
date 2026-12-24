import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AxiosError } from 'axios';
import toast from 'react-hot-toast';
import api from '../api/client';
import { CopyDaySheet } from '../components/nutrition/CopyDaySheet';
import { useNutritionDiary } from '../hooks/nutrition/useNutritionDiary';
import { flushPendingWrites, pendingNow } from '../lib/pendingWrites';
import { setWorkoutAccountIdentity } from '../lib/workout/accountIdentity';
import { addDaysToDateString } from '../utils/dateHelper';
import type { FoodLog } from '../types/api';

vi.mock('../api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
  memoryToken: 'token',
}));
vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), {
    error: vi.fn(),
    success: vi.fn(),
    dismiss: vi.fn(),
    loading: vi.fn(),
  }),
}));
const mockedApi = vi.mocked(api, true);
const lost = new AxiosError('Network Error', 'ERR_NETWORK');
const meals = [
  { name: 'Desayuno', mealKey: 'm0' },
  { name: 'Comida', mealKey: 'm1' },
];
const food = (date: string, product: string, mealIndex = 0) =>
  ({ date, product, mealIndex, mealKey: `m${mealIndex}`, quantity: 100, kcal: 100 }) as FoodLog;

/** What the server has, by day, and whether there is a way to it. */
let server: FoodLog[];
let network: boolean;
const setNetwork = (on: boolean) => {
  network = on;
  onlineManager.setOnline(on);
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  setWorkoutAccountIdentity('leo@test');
  setNetwork(true);
  mockedApi.get.mockImplementation(async (url: string) => {
    if (!network) throw lost;
    const date = /date=([\d-]+)/.exec(url)?.[1];
    if (url.startsWith('/nutrition/logs?'))
      return { data: server.filter((log) => log.date === date) };
    if (url === '/nutrition/meals') return { data: meals };
    return { data: { kcal: 2000 } };
  });
  mockedApi.post.mockImplementation(async (_url, body) => {
    if (!network) throw lost;
    const saved = { ...(body as FoodLog), id: server.length + 1 };
    server.push(saved);
    return { data: saved };
  });
});
afterEach(() => {
  localStorage.clear();
  setWorkoutAccountIdentity(null);
  onlineManager.setOnline(true);
});

/** Today read, and then, without a network, the day after: never read. */
async function openUnread(logs: (today: string) => FoodLog[]) {
  server = [];
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const hook = renderHook(() => useNutritionDiary(), { wrapper });
  const today = hook.result.current.selectedDate;
  server = logs(today);
  await waitFor(() => expect(hook.result.current.meals).toHaveLength(2));
  await act(async () => void (await hook.result.current.fetchData()));
  setNetwork(false);
  const day = addDaysToDateString(today, 1);
  act(() => hook.result.current.setSelectedDate(day));
  await waitFor(() => expect(hook.result.current.unread).toBe(true));
  return { ...hook, client, today, day };
}
const sentTo = (day: string) => server.filter((log) => log.date === day).map((l) => l.product);

it('copies what was read into a day that was not, once, and it goes with the app closed meanwhile', async () => {
  const { result, today, day, client, unmount } = await openUnread((d) => [
    food(d, 'Avena'),
    food(d, 'Pan'),
    food(d, 'Pan'),
  ]);
  await act(async () => void (await result.current.copyMeal(today, 0)));
  expect(result.current.foodLogs.map((log) => log.product)).toEqual(['Avena', 'Pan', 'Pan']);
  await act(async () => void (await result.current.copyMeal(today, 0)));
  expect(result.current.foodLogs).toHaveLength(3);
  expect(pendingNow()).toHaveLength(3);

  unmount();
  setNetwork(true);
  await flushPendingWrites(client);
  await flushPendingWrites(client);
  expect(sentTo(day)).toEqual(['Avena', 'Pan', 'Pan']);
  expect(pendingNow()).toHaveLength(0);
});

it('of a whole day copied, does not send what each meal turns out to have', async () => {
  const { result, today, day, client } = await openUnread((d) => [
    food(d, 'Avena'),
    food(d, 'Arroz', 1),
    food(addDaysToDateString(d, 1), ' avena'),
    // The same name in another meal is another food.
    food(addDaysToDateString(d, 1), 'Arroz'),
  ]);
  await act(async () => void (await result.current.copyMeal(today, 'all')));
  expect(result.current.foodLogs).toHaveLength(2);
  setNetwork(true);
  await act(() => flushPendingWrites(client));
  expect(sentTo(day)).toEqual([' avena', 'Arroz', 'Arroz']);
  expect(pendingNow()).toHaveLength(0);
});

it('says that the other day cannot be read, each time it is tapped', async () => {
  const { result } = await openUnread(() => []);
  await act(async () => void (await result.current.copyMeal('2020-01-01', 0)));
  await act(async () => void (await result.current.copyMeal('2020-01-01', 0)));
  expect(vi.mocked(toast.error).mock.calls.map(([text]) => text)).toEqual(
    Array(2).fill('Sin conexión: no se ha podido leer lo de ese día'),
  );
  expect(pendingNow()).toHaveLength(0);
});

it('a page of a public Wi-Fi instead of the data is the same as no network', async () => {
  const { result, today } = await openUnread((d) => [food(d, 'Avena')]);
  // The device believes it is connected: the reads leave, and fail.
  act(() => onlineManager.setOnline(true));
  await waitFor(() => expect(result.current.isFetching).toBe(false));
  await act(async () => void (await result.current.copyMeal(today, 0)));
  expect(result.current.foodLogs.map((log) => log.product)).toEqual(['Avena']);
  expect(toast.error).not.toHaveBeenCalled();
});

it('offers the days already seen when the week cannot be read', async () => {
  const { client, day } = await openUnread((d) => [food(d, 'Avena')]);
  render(
    <QueryClientProvider client={client}>
      <CopyDaySheet date={day} meals={meals} mealIndex={0} onCopy={vi.fn()} onClose={vi.fn()} />
    </QueryClientProvider>,
  );
  expect(await screen.findByText('Avena')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Copiar' })).toBeInTheDocument();
});
