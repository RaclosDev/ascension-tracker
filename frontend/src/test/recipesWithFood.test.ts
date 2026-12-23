import { expect, it } from 'vitest';
import { recipesWithFood } from '../lib/nutrition/recipesWithFood';
import type { Recipe, SavedFood } from '../types/api';

const oats = (kcal: number, extra = {}) =>
  ({
    id: 1,
    name: 'Avena',
    brand: 'Hacendado',
    kcalPer100g: kcal,
    proteinPer100g: 13,
    carbsPer100g: 60,
    fatPer100g: 7,
    ...extra,
  }) as SavedFood;
const inBowl = {
  product: 'Avena (Hacendado)',
  quantity: 50,
  kcal: 185,
  protein: 6.5,
  carbs: 30,
  fat: 3.5,
};
const milk = { product: 'Leche', quantity: 200, kcal: 90, protein: 6, carbs: 10, fat: 3 };
const recipe = (list: unknown, extra = {}): Recipe => ({
  id: 9,
  name: 'Gachas',
  description: typeof list === 'string' ? list : JSON.stringify(list),
  servings: 2,
  totalKcal: 137.5,
  totalProtein: 6.3,
  totalCarbs: 20,
  totalFat: 3.3,
  ...extra,
});

it('gives the ingredient its new figures and the totals of one serving', () => {
  const [next] = recipesWithFood([recipe([inBowl, milk])], oats(370), oats(390));
  expect(JSON.parse(next.description!)).toEqual([{ ...inBowl, kcal: 195 }, milk]);
  expect(next).toMatchObject({ id: 9, name: 'Gachas', servings: 2, totalKcal: 142.5 });
});

it('follows the food to its new name', () => {
  const [next] = recipesWithFood(
    [recipe([inBowl, milk])],
    oats(370),
    oats(390, { brand: 'Genérico' }),
  );
  expect(JSON.parse(next.description!)[0].product).toBe('Avena');
});

it.each([
  ['another food of the same name', recipe([{ ...inBowl, kcal: 150 }, milk], { totalKcal: 120 })],
  ['the same figures under another name', recipe([{ ...inBowl, product: 'Avena' }, milk])],
  ['ingredients written as text', recipe('Avena, leche y paciencia')],
  ['totals set by hand', recipe([inBowl, milk], { totalKcal: 300 })],
  ['an ingredient without an amount', recipe([inBowl, { ...milk, quantity: 0 }])],
])('leaves %s alone', (_, untouched) => {
  expect(recipesWithFood([untouched], oats(370), oats(390))).toEqual([]);
});

it('has nothing to do when only the name changed', () => {
  expect(
    recipesWithFood([recipe([inBowl, milk])], oats(370), oats(370, { name: 'Copos' })),
  ).toEqual([]);
});
