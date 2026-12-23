import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import api from '../api/client';
import { useFoodSearchLists } from '../hooks/food/useFoodSearchLists';
import type { FoodLog } from '../types/api';

vi.mock('../api/client', () => ({ default: { get: vi.fn() } }));

const food = (product: string, timesByMeal: Record<number, number>) =>
  ({ id: product.length, product, quantity: 100, timesByMeal }) as FoodLog;

it('puts first what the meal usually has', async () => {
  const recent = [food('Pollo', { 2: 5 }), food('Avena', { 0: 3 }), food('Café', { 0: 4, 2: 1 })];
  vi.mocked(api.get).mockImplementation(async (url) => ({
    data: url === '/nutrition/logs/recent' ? recent : [],
  }));
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result, rerender } = renderHook(
    ({ meal }) => useFoodSearchLists(true, meal).recentLogs.map((log) => log.product),
    { wrapper, initialProps: { meal: 0 } },
  );
  await waitFor(() => expect(result.current).toEqual(['Café', 'Avena', 'Pollo']));
  rerender({ meal: 2 });
  expect(result.current).toEqual(['Pollo', 'Café', 'Avena']);
});
