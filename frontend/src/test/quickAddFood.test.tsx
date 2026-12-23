import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import api from '../api/client';
import FoodSearchModal from '../components/FoodSearchModal';

vi.mock('../api/client', () => ({ default: { get: vi.fn(), post: vi.fn(), delete: vi.fn() } }));
vi.mock('../hooks/food/useFoodSearchLists', () => ({
  useFoodSearchLists: () => ({
    recentLogs: [
      { id: 9, product: 'Avena', quantity: 60, kcal: 222, protein: 8, carbs: 36, fat: 4 },
    ],
    savedFoods: [
      {
        id: 1,
        name: 'Yogur',
        kcalPer100g: 60,
        proteinPer100g: 4,
        servingSize: 125,
        servingLabel: 'yogur',
      },
    ],
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
}));

const onClose = vi.fn();
const onLogAdded = vi.fn();
const meals = [{ id: 1, name: 'Desayuno', mealKey: 'm1' }];
const open = (extra = {}) =>
  render(
    <FoodSearchModal
      isOpen
      onClose={onClose}
      onLogAdded={onLogAdded}
      date="2026-12-23"
      mealIndex={0}
      meals={meals as never}
      {...extra}
    />,
  );

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.post).mockResolvedValue({ status: 200, data: { id: 5 } });
});

it('adds one after another with the amount each row shows, and the search stays open', async () => {
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Añadir 60 g de Avena' }));
  await waitFor(() => expect(onLogAdded).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByRole('button', { name: 'Añadir 125 g de Yogur' }));
  await waitFor(() => expect(onLogAdded).toHaveBeenCalledTimes(2));

  const sent = vi.mocked(api.post).mock.calls.map(([, body]) => body);
  expect(sent[0]).toMatchObject({
    product: 'Avena',
    quantity: 60,
    kcal: 222,
    mealKey: 'm1',
    date: '2026-12-23',
  });
  expect(sent[1]).toMatchObject({ product: 'Yogur', quantity: 125, kcal: 75, protein: 5 });
  expect(onClose).not.toHaveBeenCalled();
});

it('is sent once however fast it is tapped, and can be sent again if it failed', async () => {
  vi.mocked(api.post).mockRejectedValueOnce({ isAxiosError: true, response: { status: 400 } });
  open();
  const add = await screen.findByRole('button', { name: 'Añadir 60 g de Avena' });
  fireEvent.click(add);
  fireEvent.click(add);
  await waitFor(() => expect(add).toBeEnabled());
  expect(api.post).toHaveBeenCalledTimes(1);
  expect(onLogAdded).not.toHaveBeenCalled();
});

it('has no quick add for a recipe, whose ingredients go one by one', async () => {
  open({ onCustomAdd: vi.fn() });
  await screen.findByText('Yogur');
  expect(screen.queryByRole('button', { name: /^Añadir \d+ g/ })).toBeNull();
});
