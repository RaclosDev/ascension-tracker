import { act, fireEvent, render, renderHook, waitFor } from '@testing-library/react';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { AxiosError } from 'axios';
import toast from 'react-hot-toast';
import api from '../api/client';
import { useMyFoodsData } from '../hooks/my-foods/useMyFoodsData';
import { useNutritionDiary } from '../hooks/nutrition/useNutritionDiary';
import { logFood } from '../lib/nutrition/logFood';
import { invalidateDiary } from '../lib/nutrition/invalidateDiary';
import { setWorkoutAccountIdentity } from '../lib/workout/accountIdentity';
import type { FoodLog } from '../types/api';

vi.mock('../api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));
vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), dismiss: vi.fn() }),
}));
const mockedApi = vi.mocked(api, true);

const logFor = (date: string): FoodLog =>
  ({
    id: 7,
    date,
    mealIndex: 0,
    mealKey: 'm0',
    mealName: 'Desayuno',
    product: `Avena ${date}`,
    quantity: 100,
    kcal: 300,
    protein: 10,
    carbs: 50,
    fat: 5,
  }) as FoodLog;

function setup() {
  mockedApi.get.mockImplementation(async (url: string) => {
    const date = /date=([\d-]+)/.exec(url)?.[1] ?? '';
    if (url.startsWith('/nutrition/logs')) {
      // Slow response for any other day, so the previous day would be visible in the meantime.
      if (date !== new Date().toISOString().slice(0, 10)) {
        await new Promise((r) => setTimeout(r, 50));
      }
      return { data: [logFor(date)] };
    }
    return { data: [] };
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, ...renderHook(() => useNutritionDiary(), { wrapper }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  onlineManager.setOnline(true);
});

it('does not save a blank or zero quantity when editing a log', async () => {
  const { result } = setup();
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => result.current.handleEditLog(result.current.foodLogs[0]));
  act(() => result.current.handleEditQuantityChange('0'));
  act(() => result.current.handleUpdateLog());
  expect(mockedApi.put).not.toHaveBeenCalled();
  expect(toast.error).toHaveBeenCalledWith('Indica una cantidad mayor que 0');
});

it('does not show the previous day logs while a new date loads', async () => {
  const { result } = setup();
  await waitFor(() => expect(result.current.loading).toBe(false));
  const firstDay = result.current.selectedDate;
  act(() => result.current.setSelectedDate('2020-01-01'));
  expect(result.current.foodLogs.some((l: FoodLog) => l.product.includes(firstDay))).toBe(false);
  // The page keeps its frame (no skeleton): only the day is loading.
  expect(result.current.loading).toBe(false);
  expect(result.current.dayLoading).toBe(true);
  expect(result.current.meals).toBeDefined();
  await waitFor(() => expect(result.current.dayLoading).toBe(false));
  expect(result.current.foodLogs[0].product).toContain('2020-01-01');
});

it('asks for the settings once, not again with every day', async () => {
  const { result } = setup();
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => result.current.setSelectedDate('2020-01-01'));
  await waitFor(() => expect(result.current.dayLoading).toBe(false));
  act(() => result.current.setSelectedDate('2020-01-02'));
  await waitFor(() => expect(result.current.dayLoading).toBe(false));
  const settingsCalls = mockedApi.get.mock.calls.filter(([url]) => url === '/settings');
  expect(settingsCalls).toHaveLength(1);
});

it('shows an edit at once, sends the next one after it, and refused puts back that row alone', async () => {
  const answers: { ok: (value: unknown) => void; no: (reason: unknown) => void }[] = [];
  mockedApi.put.mockImplementation(() => new Promise((ok, no) => answers.push({ ok, no })));
  const { result } = setup();
  await waitFor(() => expect(result.current.loading).toBe(false));
  const was = result.current.foodLogs[0].quantity;
  const edit = async (grams: string) => {
    act(() => result.current.handleEditLog(result.current.foodLogs[0]));
    act(() => result.current.handleEditQuantityChange(grams));
    await act(async () => result.current.handleUpdateLog());
    expect(result.current.editingLog).toBeNull();
    await waitFor(() => expect(result.current.foodLogs[0].quantity).toBe(Number(grams)));
  };
  await edit('150');
  await edit('175');
  expect(mockedApi.put).toHaveBeenCalledTimes(1);
  await act(async () => answers[0].ok({ data: {} }));
  expect(mockedApi.put).toHaveBeenLastCalledWith(
    expect.any(String),
    expect.objectContaining({ quantity: 175 }),
  );
  await act(async () => answers[1].no({ response: { status: 500 } }));
  await waitFor(() => expect(result.current.foodLogs[0].quantity).not.toBe(175));
  expect(was).not.toBe(175);
  expect(toast.error).toHaveBeenCalled();
});

it('invalidateDiary refreshes every query that depends on the diary', async () => {
  const client = new QueryClient();
  const spy = vi.spyOn(client, 'invalidateQueries');
  await invalidateDiary(client);
  const keys = spy.mock.calls.map((c) => (c[0] as { queryKey: string[] }).queryKey[0]);
  expect(keys).toEqual(
    expect.arrayContaining([
      'nutritionData',
      'nutrition',
      'dashboard',
      'trackingWeeks',
      'foodLists',
      'myFoodsData',
    ]),
  );
});

/** The changes sent and still to be answered, and the way to write one. */
function editing() {
  const answers: { ok: (value: unknown) => void; no: (reason: unknown) => void }[] = [];
  mockedApi.put.mockImplementation(() => new Promise((ok, no) => answers.push({ ok, no })));
  const edit = async (diary: ReturnType<typeof setup>['result'], grams: string) => {
    act(() => diary.current.handleEditLog(diary.current.foodLogs[0]));
    act(() => diary.current.handleEditQuantityChange(grams));
    await act(async () => diary.current.handleUpdateLog());
  };
  return { answers, edit };
}

it('keeps the order of the changes even if the diary was left in between', async () => {
  const { answers, edit } = editing();
  const first = setup();
  await waitFor(() => expect(first.result.current.loading).toBe(false));
  await edit(first.result, '200');
  first.unmount();
  const second = setup();
  await waitFor(() => expect(second.result.current.loading).toBe(false));
  await edit(second.result, '300');
  expect(mockedApi.put).toHaveBeenCalledTimes(1);
  await act(async () => answers[0].ok({ data: {} }));
  expect(mockedApi.put).toHaveBeenCalledTimes(2);
  await act(async () => answers[1].ok({ data: {} }));
});

it('with two changes refused in a row goes back to what the server has', async () => {
  const { answers, edit } = editing();
  const { result } = setup();
  await waitFor(() => expect(result.current.loading).toBe(false));
  const was = result.current.foodLogs[0].quantity;
  await edit(result, '200');
  await edit(result, '300');
  mockedApi.get.mockRejectedValue(new Error('no'));
  await act(async () => answers[0].no(new Error('no')));
  await act(async () => answers[1].no(new Error('no')));
  await waitFor(() => expect(result.current.foodLogs[0].quantity).toBe(was));
});

/** Presses the «Deshacer» of the last notice. */
async function undo() {
  const notice = vi.mocked(toast.success).mock.lastCall![0] as (t: { id: string }) => ReactNode;
  const view = render(<>{notice({ id: 't' })}</>);
  await act(async () => fireEvent.click(view.getByRole('button', { name: 'Deshacer' })));
  view.unmount();
}

it('changed and deleted without a network, stays that way; undone, is written down again as it was', async () => {
  setWorkoutAccountIdentity('leo@test');
  const { result } = setup();
  await waitFor(() => expect(result.current.loading).toBe(false));
  const offline = () => new AxiosError('Network Error', 'ERR_NETWORK');
  mockedApi.put.mockRejectedValue(offline());
  mockedApi.delete.mockRejectedValue(offline());
  mockedApi.post.mockRejectedValue(offline());
  act(() => result.current.handleEditLog(result.current.foodLogs[0]));
  act(() => result.current.handleEditQuantityChange('200'));
  await act(async () => result.current.handleUpdateLog());
  expect(result.current.foodLogs[0]).toMatchObject({ quantity: 200, kcal: 600 });

  await act(async () => result.current.handleDeleteLog(7));
  expect(result.current.foodLogs).toEqual([]);
  expect(toast.error).not.toHaveBeenCalled();
  await undo();
  await waitFor(() => expect(result.current.foodLogs[0]?.quantity).toBe(200));
  // Whether the deletion got there is not known: both wait, and closing the app loses neither.
  const kept = JSON.parse(localStorage.getItem('ascension_pending_writes:leo%40test')!);
  expect(kept).toMatchObject([{ method: 'delete' }, { url: '/nutrition/logs' }]);
  expect(result.current.foodLogs).toHaveLength(1);
  localStorage.clear();
  setWorkoutAccountIdentity(null);
});

it('dropped on another meal, moves at once and goes to the server whole', async () => {
  const { result } = setup();
  const meal = { mealKey: 'm1', name: 'Cena', icon: '🌙' };
  const answer = mockedApi.get.getMockImplementation()!;
  mockedApi.get.mockImplementation(async (url: string) =>
    url === '/nutrition/meals'
      ? { data: [{ mealKey: 'm0', name: 'Desayuno' }, meal] }
      : answer(url),
  );
  await waitFor(() => expect(result.current.loading).toBe(false));
  await act(async () => void (await result.current.fetchData()));
  await waitFor(() => expect(result.current.meals).toHaveLength(2));
  mockedApi.put.mockReturnValue(new Promise(() => {}));
  const log = result.current.foodLogs[0];
  const drop = { preventDefault: vi.fn(), dataTransfer: { getData: () => JSON.stringify(log) } };
  await act(async () => result.current.handleDropOnMeal(drop as never, 1));
  const moved = { quantity: 100, kcal: 300, mealIndex: 1, mealKey: 'm1', mealName: 'Cena' };
  expect(result.current.foodLogs[0]).toMatchObject(moved);
  expect(mockedApi.put).toHaveBeenCalledExactlyOnceWith(
    '/nutrition/logs/7',
    expect.objectContaining(moved),
  );
});

it('copies a meal as it was left here, not as the server still has it', async () => {
  setWorkoutAccountIdentity('leo@test');
  const { result } = setup();
  await waitFor(() => expect(result.current.loading).toBe(false));
  const today = result.current.selectedDate;
  const waiting = [
    {
      id: 'food-log:7',
      method: 'put',
      url: '/nutrition/logs/7',
      body: { ...logFor('2020-01-01'), quantity: 40 },
    },
    { id: 'food-log:8', method: 'delete', url: '/nutrition/logs/8', body: { id: 8, date: today } },
  ];
  localStorage.setItem('ascension_pending_writes:leo%40test', JSON.stringify(waiting));
  const meals = [{ mealKey: 'm0', name: 'Desayuno' }];
  mockedApi.get.mockImplementation(async (url: string) => ({
    data:
      url === '/nutrition/meals'
        ? meals
        : !url.startsWith('/nutrition/logs')
          ? []
          : url.includes(today)
            ? [{ ...logFor('2020-01-01'), id: 8, date: today }]
            : [logFor('2020-01-01')],
  }));
  await act(async () => void (await result.current.fetchData()));
  mockedApi.post.mockResolvedValue({ data: {} });
  await waitFor(() => expect(result.current.meals).toHaveLength(1));
  await act(async () => void (await result.current.copyMeal('2020-01-01', 0)));
  expect(mockedApi.post).toHaveBeenCalledExactlyOnceWith(
    '/nutrition/logs',
    expect.objectContaining({ date: today, quantity: 40 }),
    expect.anything(),
  );
  localStorage.clear();
  setWorkoutAccountIdentity(null);
});

it('without a network copies what was read before, and says so when there is nothing to copy from', async () => {
  setWorkoutAccountIdentity('leo@test');
  const { client, result } = setup();
  const meals = [{ mealKey: 'm0', name: 'Desayuno' }];
  const answer = mockedApi.get.getMockImplementation()!;
  mockedApi.get.mockImplementation(async (url: string) =>
    url === '/nutrition/meals' ? { data: meals } : answer(url),
  );
  await waitFor(() => expect(result.current.loading).toBe(false));
  await act(async () => void (await result.current.fetchData()));
  await waitFor(() => expect(result.current.meals).toHaveLength(1));
  const today = result.current.selectedDate;
  onlineManager.setOnline(false);
  const lost = new AxiosError('Network Error', 'ERR_NETWORK');
  mockedApi.get.mockRejectedValue(lost);
  mockedApi.post.mockRejectedValue(lost);
  await act(async () => void (await result.current.copyMeal('2020-01-01', 0)));
  expect(mockedApi.post).not.toHaveBeenCalled();
  expect(toast.error).toHaveBeenCalledWith('Sin conexión: no se ha podido leer lo de ese día');

  client.setQueryData(['nutrition', 'days-before', today], [logFor('2020-01-01')]);
  await act(async () => void (await result.current.copyMeal('2020-01-01', 0)));
  // In the diary at once, waiting to be sent.
  await waitFor(() =>
    expect(result.current.foodLogs.map((log) => log.product)).toContain('Avena 2020-01-01'),
  );
  localStorage.clear();
  setWorkoutAccountIdentity(null);
});

it('copies a whole day in one go, each food into its meal and without what is there', async () => {
  const { result } = setup();
  await waitFor(() => expect(result.current.loading).toBe(false));
  const today = result.current.selectedDate;
  const food = (
    id: number,
    date: string,
    product: string,
    mealKey: string | null,
    mealIndex = 0,
  ) => ({
    ...logFor(date),
    id,
    product,
    mealKey,
    mealIndex,
  });
  mockedApi.get.mockImplementation(async (url: string) => ({
    data:
      url === '/nutrition/meals'
        ? [
            { mealKey: 'm0', name: 'Desayuno' },
            { mealKey: 'm1', name: 'Cena' },
          ]
        : !url.startsWith('/nutrition/logs')
          ? []
          : url.includes(today)
            ? [food(1, today, 'Avena', 'm0')]
            : [
                food(2, '2020-01-01', 'avena', 'm0'),
                food(3, '2020-01-01', 'Avena', 'm1'),
                food(4, '2020-01-01', 'Arroz', null, 1),
                food(5, '2020-01-01', 'Pan', 'gone'),
              ],
  }));
  await act(async () => void (await result.current.fetchData()));
  await waitFor(() => expect(result.current.meals).toHaveLength(2));
  mockedApi.post.mockResolvedValue({ data: {} });
  await act(async () => void (await result.current.copyMeal('2020-01-01', 'all')));
  const sent = mockedApi.post.mock.calls.map(([, body]) => body as FoodLog);
  expect(sent.map((l) => [l.product, l.mealIndex, l.mealKey, l.date])).toEqual([
    ['Avena', 1, 'm1', today],
    ['Arroz', 1, 'm1', today],
  ]);
  // One notice, with one way back for all of it.
  expect(toast.success).toHaveBeenCalledTimes(1);
});

it('a food that waits for a network can be opened and changed, and sent meanwhile it changes the saved one', async () => {
  setWorkoutAccountIdentity('leo@test');
  const { client, result } = setup();
  await waitFor(() => expect(result.current.loading).toBe(false));
  const date = result.current.selectedDate;
  const body = { ...logFor(date), id: undefined, product: 'Arroz', clientKey: 'food:1' };
  const kept = 'ascension_pending_writes:leo%40test';
  const item = { id: 'food:1', url: '/nutrition/logs', body, stamp: 's' };
  act(() => {
    localStorage.setItem(kept, JSON.stringify([item]));
    window.dispatchEvent(new Event('storage'));
  });
  const rice = () => result.current.foodLogs.filter((log) => log.product === 'Arroz');
  const change = async (grams: string, meanwhile = () => {}) => {
    act(() => result.current.handleEditLog(rice()[0]));
    act(() => result.current.handleEditQuantityChange(grams));
    await act(async () => meanwhile());
    await act(async () => result.current.handleUpdateLog());
    expect(result.current.editingLog).toBeNull();
  };
  await change('200');
  expect(rice()).toMatchObject([{ quantity: 200, kcal: 600, pending: 'food:1' }]);
  expect(JSON.parse(localStorage.getItem(kept)!)).toMatchObject([
    { body: { quantity: 100, kcal: 300 }, change: { kcal: 600 } },
  ]);

  mockedApi.put.mockResolvedValue({ data: {} });
  await change('300', () => {
    localStorage.removeItem(kept);
    window.dispatchEvent(new Event('storage'));
    client.setQueriesData<{ foodLogs: FoodLog[] }>({ queryKey: ['nutritionData'] }, (day) =>
      day?.foodLogs ? { ...day, foodLogs: [...day.foodLogs, { ...body, id: 9 }] } : day,
    );
  });
  expect(mockedApi.put).toHaveBeenCalledExactlyOnceWith(
    '/nutrition/logs/9',
    expect.objectContaining({ id: 9, quantity: 300, kcal: 900 }),
  );
  localStorage.clear();
  setWorkoutAccountIdentity(null);
});

it('says that a day never read cannot be read without a connection', async () => {
  const { result } = setup();
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.isError).toBe(false);
  onlineManager.setOnline(false);
  act(() => result.current.setSelectedDate('2026-01-02'));
  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(result.current.foodLogs).toEqual([]);
});

const OTHER_DAY = '2026-01-02';
const lunch = {
  date: OTHER_DAY,
  mealIndex: 0,
  mealKey: 'm0',
  product: 'Pan',
  quantity: 100,
  kcal: 250,
  protein: 9,
  carbs: 48,
  fat: 2,
};

it('lets write down, correct and take out food in a day never read, and then shows what the server has', async () => {
  localStorage.clear();
  setWorkoutAccountIdentity('nora@test');
  const { client, result } = setup();
  const meals = [{ name: 'Desayuno', mealKey: 'm0' }];
  await waitFor(() => expect(result.current.loading).toBe(false));
  client.setQueryData(['nutritionData', result.current.selectedDate], (day: object) => ({
    ...day,
    meals,
    macros: { kcal: 2200, protein: 160, carbs: 200, fat: 60 },
  }));
  onlineManager.setOnline(false);
  act(() => result.current.setSelectedDate(OTHER_DAY));
  await waitFor(() => expect(result.current.unread).toBe(true));
  expect(result.current).toMatchObject({ dayLoading: false, isError: true, meals });
  expect(result.current.macros?.kcal).toBe(2200);

  mockedApi.post.mockRejectedValue(new AxiosError('Network Error', 'ERR_NETWORK'));
  await act(async () => {
    logFood(lunch, 'Pan');
  });
  await waitFor(() => expect(result.current.consumed.kcal).toBe(250));
  act(() => result.current.handleEditLog(result.current.foodLogs[0]));
  act(() => result.current.handleEditQuantityChange('200'));
  await act(async () => result.current.handleUpdateLog());
  expect(result.current.consumed.kcal).toBe(500);
  await act(async () => result.current.handleDeleteLog(result.current.foodLogs[0].pending!));
  expect(result.current.foodLogs).toEqual([]);

  act(() => onlineManager.setOnline(true));
  await waitFor(() => expect(result.current.foodLogs[0]?.product).toContain(OTHER_DAY));
  expect(result.current).toMatchObject({ unread: false, isError: false });
  localStorage.clear();
  setWorkoutAccountIdentity(null);
});

it('does not say the targets a coach set for another day', async () => {
  const { client, result } = setup();
  await waitFor(() => expect(result.current.loading).toBe(false));
  client.setQueryData(['nutritionData', result.current.selectedDate], (day: object) => ({
    ...day,
    macros: {
      kcal: 2900,
      protein: 160,
      carbs: 200,
      fat: 60,
      coachName: 'Eva',
      dayType: 'TRAINING',
    },
  }));
  onlineManager.setOnline(false);
  act(() => result.current.setSelectedDate(OTHER_DAY));
  await waitFor(() => expect(result.current.unread).toBe(true));
  expect(result.current.macros).toMatchObject({ kcal: 0, coachName: null, dayType: null });
});

it('does not offer to send again a change of a food deleted elsewhere', async () => {
  setWorkoutAccountIdentity('nora@test');
  const { result } = setup();
  await waitFor(() => expect(result.current.loading).toBe(false));
  mockedApi.put.mockRejectedValue(
    new AxiosError('x', undefined, undefined, undefined, { status: 404 } as never),
  );
  act(() => result.current.handleEditLog(result.current.foodLogs[0]));
  act(() => result.current.handleEditQuantityChange('50'));
  const reads = mockedApi.get.mock.calls.length;
  act(() => result.current.handleUpdateLog());
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Ya no estaba: se había borrado'));
  await waitFor(() => expect(mockedApi.get.mock.calls.length).toBeGreaterThan(reads));
});

it('my foods never read are not an empty list without a connection', () => {
  const { client } = setup();
  onlineManager.setOnline(false);
  const { result } = renderHook(() => useMyFoodsData(), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  expect(result.current.isError).toBe(true);
});
