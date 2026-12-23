import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, expect, it, vi } from 'vitest';
import api from '../api/client';
import { CopyDaySheet } from '../components/nutrition/CopyDaySheet';

vi.mock('../api/client', () => ({ default: { get: vi.fn() } }));
beforeEach(() => vi.clearAllMocks());

const meals = [
  { name: 'Desayuno', mealKey: 'breakfast' },
  { name: 'Comida', mealKey: 'lunch' },
];
const log = (date: string, product: string, mealKey = 'breakfast') => ({
  date,
  product,
  mealKey,
  mealIndex: 0,
  kcal: 100,
});

function open(data: unknown) {
  vi.mocked(api.get).mockResolvedValue({ data });
  const onCopy = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CopyDaySheet
        date="2026-12-23"
        meals={meals}
        mealIndex={0}
        onCopy={onCopy}
        onClose={vi.fn()}
      />
    </QueryClientProvider>,
  );
  return onCopy;
}

it('reads the week before once and copies the day chosen', async () => {
  const onCopy = open([
    log('2026-12-21', 'Avena'),
    log('2026-12-21', 'Leche'),
    log('2026-12-20', 'Arroz', 'lunch'),
    log('2026-12-18', 'Tostada'),
  ]);
  await screen.findByText('Avena, Leche');
  expect(screen.getByText('200 kcal')).toBeInTheDocument();
  expect(screen.queryByText('Arroz')).toBeNull();
  expect(api.get).toHaveBeenCalledTimes(1);
  expect(vi.mocked(api.get).mock.calls[0][0]).toBe(
    '/nutrition/logs/range?from=2026-12-16&to=2026-12-22',
  );
  expect(screen.getAllByRole('radio')[0]).toBeChecked();
  fireEvent.click(screen.getByText('Tostada'));
  fireEvent.click(screen.getByRole('button', { name: 'Copiar' }));
  expect(onCopy).toHaveBeenCalledWith('2026-12-18', false);
});

it('brings the whole day, each food in its meal, without asking again', async () => {
  const onCopy = open([
    log('2026-12-20', 'Arroz', 'lunch'),
    log('2026-12-20', 'Avena'),
    log('2026-12-20', 'Pan', 'gone'),
  ]);
  await screen.findByText('Avena');
  fireEvent.click(screen.getByRole('button', { name: 'Todo el día' }));
  expect(screen.getByText('Avena, Arroz')).toBeInTheDocument();
  expect(screen.getByText('200 kcal')).toBeInTheDocument();
  expect(screen.getByText(/Copiar todo el día/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Copiar' }));
  expect(onCopy).toHaveBeenCalledWith('2026-12-20', true);
  expect(api.get).toHaveBeenCalledTimes(1);
});

it('has nothing to copy when the week was empty', async () => {
  open([]);
  await waitFor(() => screen.getByText(/Sin nada anotado/));
  expect(screen.queryByRole('button', { name: 'Copiar' })).toBeNull();
});
