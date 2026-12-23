import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import toast from 'react-hot-toast';
import api from '../api/client';
import { useMealSelection } from '../hooks/my-foods/useMealSelection';

vi.mock('../api/client', () => ({ default: { post: vi.fn() } }));

it('closes at the tap, and of several foods tries again only the refused ones', async () => {
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  const failed = vi.spyOn(toast, 'error');
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const foods = [1, 2].map((id) => ({
    id,
    name: `Food ${id}`,
    kcalPer100g: 100,
    proteinPer100g: 10,
    carbsPer100g: 10,
    fatPer100g: 2,
  }));
  const { result } = renderHook(() => useMealSelection(foods), { wrapper });
  act(() => result.current.setSelectedFoods(new Set([1, 2])));
  act(() => result.current.openMealSelector());
  vi.mocked(api.post)
    .mockResolvedValueOnce({ data: {} })
    .mockRejectedValueOnce(new Error('refused'));
  act(() => result.current.handleBulkAddToMeal(0));
  expect(result.current.isMealSelectorOpen).toBe(false);
  expect(result.current.selectedFoods.size).toBe(0);
  await waitFor(() => expect(failed).toHaveBeenCalledOnce());
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['nutritionData'] });

  vi.mocked(api.post).mockResolvedValue({ data: {} });
  const notice = failed.mock.calls[0][0] as unknown as (t: { id: string }) => {
    props: { children: { props: { onClick: () => void } }[] };
  };
  await act(async () => notice({ id: 't' }).props.children[1].props.onClick());
  expect(api.post).toHaveBeenCalledTimes(3);
  expect(api.post).toHaveBeenLastCalledWith(
    '/nutrition/logs',
    expect.objectContaining({ product: 'Food 2' }),
    expect.anything(),
  );
  client.clear();
});
