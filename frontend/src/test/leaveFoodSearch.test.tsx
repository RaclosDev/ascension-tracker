import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import FoodSearchModal from '../components/FoodSearchModal';
import FoodFormModal from '../components/my-foods/FoodFormModal';
import { getConfirmation, settleConfirmation, subscribeConfirmation } from '../lib/confirmation';

vi.mock('../api/client', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock('../hooks/food/useFoodSearchLists', () => ({
  useFoodSearchLists: () => ({
    recentLogs: [],
    savedFoods: [],
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
}));

const onClose = vi.fn();
const escape = () => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
const enter = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const asked = () => waitFor(() => expect(getConfirmation()?.title).toBe('¿Salir sin guardar?'));

let unsubscribe = () => {};
beforeEach(() => {
  unsubscribe = subscribeConfirmation(() => {});
  onClose.mockClear();
  render(
    <FoodSearchModal
      isOpen
      onClose={onClose}
      date="2026-12-24"
      mealIndex={0}
      meals={[{ id: 1, name: 'Cena' }]}
    />,
  );
});
afterEach(() => {
  settleConfirmation(false);
  unsubscribe();
  cleanup();
});

it.each([
  ['a food', 'Crear alimento', 'Nombre'],
  ['kcal alone', 'Solo kcal', 'Kcal'],
  ['a description', 'Describir o dictar', undefined],
])('asks before losing %s half written, and not with nothing written', async (_, way, label) => {
  enter(way);
  escape();
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  onClose.mockClear();

  fireEvent.change(label ? screen.getByLabelText(label) : screen.getByPlaceholderText(/Haz una/), {
    target: { value: '12' },
  });
  escape();
  await asked();
  settleConfirmation(false);
  await waitFor(() => expect(getConfirmation()).toBeNull());
  expect(onClose).not.toHaveBeenCalled();

  escape();
  await asked();
  settleConfirmation(true);
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
});

it('the arrow asks too, and the name brought from the search is nothing written', async () => {
  fireEvent.change(screen.getByPlaceholderText(/Busca comida/), { target: { value: 'pan' } });
  enter(/Crear «pan»/);
  enter('Volver');
  expect(getConfirmation()).toBeNull();
  enter(/Crear «pan»/);
  fireEvent.change(screen.getByLabelText('Kcal'), { target: { value: '250' } });
  enter('Volver');
  await asked();
  settleConfirmation(true);
  expect(await screen.findByPlaceholderText(/Busca comida/)).toHaveValue('pan');
});

it('the bin of a sheet does not open with the focus on it', () => {
  cleanup();
  const values = { protein: '1', carbs: '1', fat: '1', kcal: '17' };
  render(
    <FoodFormModal
      isOpen
      onClose={vi.fn()}
      foodForm={{ name: 'Pan', brand: '', ...values, servingSize: '', servingLabel: '' }}
      updateFoodForm={vi.fn()}
      handleAddSavedFood={vi.fn()}
      editingFoodId={3}
      handleDeleteFood={vi.fn()}
    />,
  );
  expect(screen.getByRole('dialog')).toHaveFocus();
});
