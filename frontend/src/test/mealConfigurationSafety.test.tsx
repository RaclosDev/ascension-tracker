import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import api from '../api/client';
import MealConfigurator from '../components/MealConfigurator';
vi.mock('../api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));
vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<typeof import('@tanstack/react-query')>()),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
it('does not recreate meals when the user intentionally has an empty configuration', async () => {
  vi.mocked(api.get).mockResolvedValueOnce({ data: [] });
  render(<MealConfigurator />, { wrapper: MemoryRouter });
  await screen.findByRole('button', { name: /Restablecer/ });
  expect(api.post).not.toHaveBeenCalled();
});
it('does not create duplicate meals as a fallback when reset fails', async () => {
  vi.mocked(api.get).mockResolvedValueOnce({ data: [] });
  vi.mocked(api.post).mockRejectedValueOnce(new Error('offline'));
  render(<MealConfigurator />, { wrapper: MemoryRouter });
  fireEvent.click(await screen.findByRole('button', { name: /Restablecer/ }));
  await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
  expect(api.post).toHaveBeenCalledWith('/nutrition/meals/reset');
});
it('creates an added meal only on saving, once, and keeps it if the rest fails', async () => {
  vi.mocked(api.get).mockResolvedValueOnce({ data: [{ id: 1, name: 'Desayuno', sortOrder: 0 }] });
  vi.mocked(api.post).mockResolvedValue({ data: { id: 2, mealKey: 'k2' } });
  vi.mocked(api.put)
    .mockResolvedValueOnce({ data: [] })
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue({ data: [] });
  render(<MealConfigurator />, { wrapper: MemoryRouter });
  fireEvent.click(await screen.findByRole('button', { name: 'Añadir comida' }));
  expect(screen.getByDisplayValue('Nueva comida')).toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalled();

  const save = () => screen.getByRole('button', { name: 'Guardar' });
  const button = save();
  fireEvent.click(button);
  fireEvent.click(button);
  await waitFor(() => expect(api.put).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(save()).toBeEnabled());
  expect(api.post).toHaveBeenCalledTimes(1);

  fireEvent.click(save());
  await waitFor(() => expect(api.put).toHaveBeenCalledTimes(3));
  expect(api.post).toHaveBeenCalledTimes(1);
  expect(vi.mocked(api.put).mock.calls[2][1]).toMatchObject([
    { id: 1, sortOrder: 0 },
    { id: 2, name: 'Nueva comida', sortOrder: 1 },
  ]);
});
