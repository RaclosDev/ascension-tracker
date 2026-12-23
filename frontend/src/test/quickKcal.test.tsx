import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('../api/client', () => ({ default: { get: vi.fn(), post: vi.fn(), delete: vi.fn() } }));

import api from '../api/client';
import { QuickKcalForm } from '../components/food/QuickKcalForm';
import { logPortion } from '../utils/nutritionHelpers';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
const form = () => {
  const onClose = vi.fn();
  render(
    <QuickKcalForm
      meal={{ date: '2026-12-23', mealIndex: 1, mealKey: 'k' }}
      mealLabel="Comida"
      onClose={onClose}
    />,
  );
  return onClose;
};
const save = () => screen.getByRole('button', { name: 'Añadir a Comida' });

it('writes the kcal down as one serving, without a food of its own', async () => {
  vi.mocked(api.post).mockResolvedValue({ data: { id: 7 } });
  const onClose = form();
  expect(save()).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Kcal'), { target: { value: '850' } });
  fireEvent.click(save());
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  const [url, body] = vi.mocked(api.post).mock.calls[0] as [string, Record<string, unknown>];
  expect(url).toBe('/nutrition/logs');
  expect(body).toMatchObject({ mealKey: 'k', product: 'Comida fuera · 1 ración', kcal: 850 });
  expect(logPortion(body as { product: string })).toEqual({ label: 'ración', amount: 100 });
  expect(api.post).toHaveBeenCalledTimes(1);
});

it('works the kcal out of the macros, and stops what cannot be', () => {
  form();
  fireEvent.change(screen.getByLabelText('Proteína'), { target: { value: '40' } });
  expect(screen.getByLabelText('Kcal')).toHaveValue('160');
  fireEvent.change(screen.getByLabelText('Kcal'), { target: { value: '90000' } });
  expect(save()).toBeDisabled();
});
