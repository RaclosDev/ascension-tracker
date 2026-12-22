import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import api from '../api/client';
import { PlanFoodSearch } from '../components/coach/PlanFoodSearch';
import {
  mealDraftNutrition,
  nutritionDraft,
  nutritionProblem,
  nutritionRequest,
  squareNote,
  macroGaps,
  type NutritionDraft,
} from '../lib/coach/nutritionDraft';

vi.mock('../api/client', () => ({ default: { get: vi.fn() } }));

const rice = { name: 'Arroz blanco', protein: 7, carbs: 78, fat: 0.6 };
const draft = (): NutritionDraft => ({
  ...nutritionDraft(null),
  training: { protein: '150', carbs: '250', fat: '70' },
  rest: { protein: '150', carbs: '200', fat: '70' },
  meals: [
    {
      id: '1',
      dayType: 'TRAINING' as const,
      slotName: 'Comida',
      recipeId: null,
      deletedName: null,
      servings: '1',
      food: rice,
      grams: '80',
    },
    {
      id: '2',
      dayType: 'TRAINING' as const,
      slotName: 'Comida',
      recipeId: 'r1',
      deletedName: null,
      servings: '1',
      alternative: true,
    },
  ],
});

describe('a planned meal can be a loose food in grams, or another option', () => {
  it('sends the food with its grams and the alternative as such', () => {
    expect(nutritionProblem(draft())).toBeNull();
    expect(nutritionRequest(draft())?.meals).toEqual([
      { dayType: 'TRAINING', slotName: 'Comida', food: rice, grams: 80 },
      { dayType: 'TRAINING', slotName: 'Comida', recipeId: 'r1', servings: 1, alternative: true },
    ]);
  });

  it('works out a food by its grams and asks for them when they are missing', () => {
    expect(mealDraftNutrition(draft().meals[0], [])).toMatchObject({ carbs: 62.4, kcal: 277 });
    const value = draft();
    value.meals[0].grams = '';
    expect(nutritionProblem(value)).toBe('Los gramos de «Arroz blanco» van de 1 a 1000.');
  });

  it('warns at publishing when the dishes do not add up to the day', () => {
    // 80 g of rice is 277 kcal against a 2.230 kcal training day; the alternative does not count.
    const value = draft();
    value.meals = value.meals.slice(0, 1);
    expect(squareNote(value, [])).toBe(' Ojo, los platos no cuadran (entreno: faltan 1.953 kcal).');
  });

  it('takes several dishes in one meal, all under its name, and reads them back as such', () => {
    const value = draft();
    value.meals = [
      { ...value.meals[0], slotName: 'Cena' },
      { ...value.meals[0], id: '3', slotName: '', food: { ...rice, name: 'Brócoli' }, part: true },
    ];
    const meals = nutritionRequest(value)!.meals;
    expect(meals.map((meal) => meal.slotName)).toEqual(['Cena', 'Cena']);
    const back = nutritionDraft({
      training: { kcal: 2230, protein: 150, carbs: 250, fat: 70 },
      rest: { kcal: 2030, protein: 150, carbs: 200, fat: 70 },
      notes: null,
      meals: meals.map((meal) => ({
        dayType: meal.dayType,
        slotName: meal.slotName,
        recipeId: null,
        name: meal.food!.name,
        description: null,
        servings: 0.8,
        kcal: 277,
        protein: 5.6,
        carbs: 62.4,
        fat: 0.5,
        grams: 80,
        alternative: false,
      })),
    });
    expect(back.meals.map((meal) => meal.part)).toEqual([false, true]);
  });

  it('starts the first plan from the kcal agreed at sign-up', () => {
    expect(nutritionDraft(null, 1800).training).toEqual({
      protein: '135',
      carbs: '180',
      fat: '60',
    });
    expect(nutritionDraft(null).rest).toEqual({ protein: '', carbs: '', fat: '' });
  });

  it('comes back from a published plan per 100 g, ready to edit', () => {
    const plan = nutritionDraft({
      training: { kcal: 2000, protein: 150, carbs: 250, fat: 70 },
      rest: { kcal: 1800, protein: 150, carbs: 200, fat: 70 },
      notes: null,
      meals: [
        {
          dayType: 'TRAINING',
          slotName: 'Comida',
          recipeId: null,
          name: 'Arroz blanco',
          description: null,
          servings: 0.8,
          kcal: 288,
          protein: 5.6,
          carbs: 62.4,
          fat: 0.5,
          grams: 80,
          alternative: false,
        },
      ],
    });
    expect(plan.meals[0]).toMatchObject({ food: { name: 'Arroz blanco', carbs: 78 }, grams: '80' });
    expect(plan.meals[0].deletedName).toBeNull();
  });

  it('offers generic foods as you type, the first on Enter, brands on request, and hands the food over per 100 g', async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        products: [
          {
            product_name: 'Arroz SOS largo',
            nutriments: { proteins_100g: 7, carbohydrates_100g: 78, fat_100g: 0.6 },
          },
        ],
      },
    });
    const onPick = vi.fn();
    render(<PlanFoodSearch label="Buscar alimento" onPick={onPick} onCancel={() => {}} />);
    fireEvent.change(screen.getByLabelText('Buscar alimento'), { target: { value: 'arroz' } });
    // The generic ones answer at once, without the external search.
    expect(screen.getByRole('button', { name: /Arroz blanco \(crudo\)/ })).toBeTruthy();
    expect(api.get).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByLabelText('Buscar alimento'), { key: 'Enter' });
    expect(onPick).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Buscar marcas' }));
    fireEvent.click(await screen.findByRole('button', { name: /Arroz SOS largo/ }));
    await waitFor(() => expect(onPick).toHaveBeenCalledWith({ ...rice, name: 'Arroz SOS largo' }));
  });

  it('keeps the generic foods when the brand search is down, and takes one written by hand', async () => {
    vi.mocked(api.get).mockRejectedValue(new Error('503'));
    const onPick = vi.fn();
    render(<PlanFoodSearch label="Buscar alimento" onPick={onPick} onCancel={() => {}} />);
    fireEvent.change(screen.getByLabelText('Buscar alimento'), { target: { value: 'pollo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Buscar marcas' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Pechuga de pollo/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Escribirlo a mano' }));
    fireEvent.change(screen.getByLabelText('Proteína'), { target: { value: '20' } });
    fireEvent.change(screen.getByLabelText('Hidratos'), { target: { value: '0' } });
    fireEvent.change(screen.getByLabelText('Grasa'), { target: { value: '2,5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Usar este alimento' }));
    expect(onPick).toHaveBeenCalledWith({ name: 'pollo', protein: 20, carbs: 0, fat: 2.5 });
  });
});

describe('macroGaps', () => {
  it('agrees the verb with the macro it names', () => {
    expect(macroGaps({ over: ['carbs'], short: ['protein'] })).toEqual([
      'se pasan los hidratos',
      'falta la proteína',
    ]);
    expect(macroGaps({ over: ['fat'], short: ['protein', 'fat'] })).toEqual([
      'se pasa la grasa',
      'faltan la proteína y la grasa',
    ]);
  });
});
