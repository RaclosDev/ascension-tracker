import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import ManualFoodForm from '../components/food/ManualFoodForm';
import api from '../api/client';
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), dismiss: vi.fn() }));
vi.mock('../api/client', () => ({ default: { post: vi.fn() } }));
vi.mock('react-hot-toast', () => ({ default: toast }));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
const form = { name: 'Pan', brand: '', kcal: '200', protein: '10', carbs: '30', fat: '4' };
function setup(quantity = 100) {
  render(
    <ManualFoodForm
      mealLabel="Cena"
      manualForm={form}
      updateManualForm={vi.fn()}
      quantity={quantity}
      setQuantity={vi.fn()}
      ocrLoading={false}
      selectedMealIndex={0}
      selectedMealKey="stable-breakfast"
      date="2026-10-31"
      onClose={vi.fn()}
    />,
  );
  return screen.getByLabelText('Nombre').closest('form')!;
}
it('rejects a zero quantity instead of recording an implicit 100 grams', () => {
  fireEvent.submit(setup(0));
  expect(api.post).not.toHaveBeenCalled();
});
it('is written down once however fast it is sent, and says apart if the catalog fails', async () => {
  vi.mocked(api.post).mockResolvedValueOnce({ data: {} }).mockRejectedValueOnce(new Error('no'));
  const element = setup();
  fireEvent.submit(element);
  fireEvent.submit(element);
  expect(vi.mocked(api.post).mock.calls.map(([url]) => url)).toEqual([
    '/nutrition/logs',
    '/nutrition/my-foods',
  ]);
  expect(api.post).toHaveBeenCalledWith(
    '/nutrition/logs',
    expect.objectContaining({ mealKey: 'stable-breakfast' }),
    expect.anything(),
  );
  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith('No se ha podido guardar en Mis alimentos.'),
  );
});
