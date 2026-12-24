import { describe, expect, it } from 'vitest';
import type { FoodLog } from '../../types/api';
import { byFullName, diaryEntry, foodOfLog, pickedRecent, pickedSaved } from './pickFood';

const recipe = {
  id: 1,
  name: 'Tortilla',
  brand: 'Receta',
  isRecipe: true,
  servingSize: 100,
  servingLabel: 'ración',
  kcalPer100g: 85.3,
  proteinPer100g: 7.2,
  carbsPer100g: 0.6,
  fatPer100g: 6.1,
};
const known = byFullName([recipe]);
const line = (change: Partial<FoodLog>): FoodLog => ({
  date: '2026-12-24',
  mealIndex: 0,
  product: 'Tortilla (Receta)',
  quantity: 200,
  kcal: 310,
  protein: 26.2,
  carbs: 2.2,
  fat: 22.2,
  ...change,
});

describe('foodOfLog', () => {
  it('repeats a recipe written down in grams by the AI with the figures it had', () => {
    const log = line({});
    expect(foodOfLog(log, known)).toBeUndefined();
    expect(diaryEntry(pickedRecent(log))).toMatchObject({
      quantity: 200,
      kcal: 310,
      protein: 26.2,
    });
  });

  it('gives a recipe written down in servings what it carries today', () => {
    const { portionsJson } = diaryEntry(pickedSaved(recipe));
    const log = line({ portionsJson, kcal: 160 });
    expect(foodOfLog(log, known)).toBe(recipe);
    expect(diaryEntry(pickedSaved(recipe, log.quantity)).kcal).toBe(170.6);
  });
});
