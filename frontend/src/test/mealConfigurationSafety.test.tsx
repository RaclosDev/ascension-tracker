import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import api from '../api/client';
import MealConfigurator from '../components/MealConfigurator';
import { confirmAction } from '../lib/confirmation';
import { setWorkoutAccountIdentity } from '../lib/workout/accountIdentity';
vi.mock('../lib/confirmation', () => ({ confirmAction: vi.fn() }));
vi.mock('../api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));
vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<typeof import('@tanstack/react-query')>()),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
afterEach(() => {
  cleanup();
  sessionStorage.clear();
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
  const server = [{ id: 1, name: 'Desayuno', sortOrder: 0 }];
  vi.mocked(api.get).mockImplementation(async () => ({ data: [...server] }));
  vi.mocked(api.post).mockImplementation(async () => {
    server.push({ id: 2, name: 'Nueva comida', sortOrder: 5 });
    return { data: { id: 2, mealKey: 'k2' } };
  });
  vi.mocked(api.put).mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ data: [] });
  render(<MealConfigurator />, { wrapper: MemoryRouter });
  fireEvent.click(await screen.findByRole('button', { name: 'Añadir comida' }));
  expect(screen.getByDisplayValue('Nueva comida')).toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalled();

  const save = () => screen.getByRole('button', { name: 'Guardar' });
  const button = save();
  fireEvent.click(button);
  fireEvent.click(button);
  await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(save()).toBeEnabled());
  expect(api.post).toHaveBeenCalledTimes(1);

  fireEvent.click(save());
  await waitFor(() => expect(api.put).toHaveBeenCalledTimes(2));
  expect(api.post).toHaveBeenCalledTimes(1);
  expect(vi.mocked(api.put).mock.calls[1][1]).toMatchObject([
    { id: 2, name: 'Nueva comida', sortOrder: 1 },
  ]);
});
it('asks before going back to the default meals', async () => {
  vi.mocked(api.get).mockResolvedValue({ data: [{ id: 1, name: 'Mi desayuno', sortOrder: 0 }] });
  vi.mocked(api.post).mockResolvedValue({ data: [{ id: 2, name: 'Desayuno', sortOrder: 0 }] });
  vi.mocked(confirmAction).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  render(<MealConfigurator />, { wrapper: MemoryRouter });
  const reset = await screen.findByRole('button', { name: 'Por defecto' });
  fireEvent.click(reset);
  await waitFor(() => expect(confirmAction).toHaveBeenCalledTimes(1));
  expect(api.post).not.toHaveBeenCalled();
  fireEvent.click(reset);
  await screen.findByDisplayValue('Desayuno');
  expect(api.post).toHaveBeenCalledExactlyOnceWith('/nutrition/meals/reset');
});
it('finds what was typed when coming back, until it is saved', async () => {
  setWorkoutAccountIdentity('meals@test');
  vi.mocked(api.get).mockImplementation(async () => ({
    data: [{ id: 1, name: 'Desayuno', sortOrder: 0 }],
  }));
  vi.mocked(api.put).mockResolvedValue({ data: [] });
  const open = () => render(<MealConfigurator />, { wrapper: MemoryRouter });
  open();
  fireEvent.change(await screen.findByLabelText('Nombre de la comida'), {
    target: { value: 'Primer desayuno' },
  });
  cleanup();
  // A failed read does not forget it.
  vi.mocked(api.get).mockRejectedValueOnce(new Error('401'));
  open();
  await screen.findByRole('button', { name: /Reintentar/i });
  cleanup();
  open();
  await screen.findByDisplayValue('Primer desayuno');
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled());
  cleanup();
  open();
  expect(await screen.findByDisplayValue('Desayuno')).toBeInTheDocument();
});
it('saves only what was changed here, over what another device left meanwhile', async () => {
  const server = [
    { id: 1, name: 'Desayuno', sortOrder: 0, fixedProtein: null },
    { id: 2, name: 'Comida', sortOrder: 1, fixedProtein: null },
  ];
  vi.mocked(api.get).mockResolvedValueOnce({ data: server.map((meal) => ({ ...meal })) });
  vi.mocked(api.put).mockResolvedValue({ data: [] });
  render(<MealConfigurator />, { wrapper: MemoryRouter });
  const names = await screen.findAllByLabelText('Nombre de la comida');
  fireEvent.change(names[1], { target: { value: 'Almuerzo' } });
  vi.mocked(api.get).mockResolvedValueOnce({
    data: [
      { ...server[0], name: 'Primer desayuno' },
      { ...server[1], fixedProtein: 40 },
      { id: 3, name: 'Recena', sortOrder: 2 },
    ],
  });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  await screen.findByDisplayValue('Primer desayuno');
  expect(vi.mocked(api.put).mock.calls[0][1]).toEqual([
    { id: 2, name: 'Almuerzo', sortOrder: 1, fixedProtein: 40 },
  ]);
  expect(screen.getByDisplayValue('Recena')).toBeInTheDocument();
});
