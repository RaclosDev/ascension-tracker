import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import RecipeFormModal, { type RecipeForm } from '../components/my-foods/RecipeFormModal';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));
vi.mock('../components/FoodSearchModal', () => ({ default: () => null }));

const oats = { product: 'Avena', quantity: 50, kcal: 180, protein: 7, carbs: 30, fat: 3 };
const form: RecipeForm = {
  name: 'Desayuno',
  description: JSON.stringify([oats]),
  kcal: '180',
  protein: '7',
  carbs: '30',
  fat: '3',
  servings: 1,
};

describe('recipe ingredients', () => {
  const update = vi.fn();
  const save = vi.fn((event: React.FormEvent) => event.preventDefault());
  beforeEach(() => {
    vi.clearAllMocks();
    render(
      <RecipeFormModal
        isOpen
        editingRecipeId={1}
        recipeForm={form}
        updateRecipeForm={update}
        onClose={vi.fn()}
        handleAddRecipe={save}
        handleDeleteRecipe={vi.fn()}
      />,
    );
  });

  it('clears persisted ingredients and totals when removing the last ingredient of an existing recipe', () => {
    expect(update).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Quitar Avena' }));
    expect(update.mock.calls[0][0]).toEqual({
      servings: 1,
      description: '[]',
      kcal: '0',
      protein: '0',
      carbs: '0',
      fat: '0',
    });
    expect(update).toHaveBeenCalledOnce();
  });

  it('scales an ingredient with its amount, also after passing through an empty field', () => {
    const grams = screen.getByLabelText('Gramos de Avena');
    fireEvent.change(grams, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar receta' }));
    expect(toast.error).toHaveBeenCalledWith('Indica cuántos gramos de Avena');
    expect(save).not.toHaveBeenCalled();

    fireEvent.change(grams, { target: { value: '100' } });
    expect(update).toHaveBeenLastCalledWith(
      {
        servings: 1,
        description: JSON.stringify([
          { product: 'Avena', quantity: 100, kcal: 360, protein: 14, carbs: 60, fat: 6 },
        ]),
        kcal: '360',
        protein: '14',
        carbs: '60',
        fat: '6',
      },
      undefined,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Guardar receta' }));
    expect(save).toHaveBeenCalledOnce();
  });

  it('shares the ingredients between the servings it makes', () => {
    fireEvent.change(screen.getByLabelText('Raciones'), { target: { value: '4' } });
    expect(update.mock.calls[0][0]).toMatchObject({ servings: 4, kcal: '45', carbs: '7.5' });
  });
});
