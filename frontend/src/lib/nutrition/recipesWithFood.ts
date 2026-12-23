import type { Recipe, SavedFood } from '../../types/api';
import { diaryEntry, pickedSaved } from './pickFood';

const FIGURES = ['kcal', 'protein', 'carbs', 'fat'] as const;
const TOTALS = {
  kcal: 'totalKcal',
  protein: 'totalProtein',
  carbs: 'totalCarbs',
  fat: 'totalFat',
} as const;
type Figures = Record<(typeof FIGURES)[number], number>;
type Ingredient = Figures & { product: string; quantity: number };

const round = (value: number) => Math.round(value * 10) / 10;
/** The figures of a recipe are rounded, and again each time an amount changes. */
const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.2, Math.abs(b) * 0.01);
const same = (a: Figures, b: Figures) => FIGURES.every((key) => close(a[key] || 0, b[key] || 0));

/** Null when the recipe keeps its ingredients as text, or anything that cannot be read whole. */
function ingredientsOf({ description }: Recipe): Ingredient[] | null {
  try {
    const list: unknown = JSON.parse(description ?? '');
    return Array.isArray(list) &&
      list.every((item) => typeof item?.product === 'string' && Number(item.quantity) > 0)
      ? (list as Ingredient[])
      : null;
  } catch {
    return null;
  }
}

/**
 * The recipes that carry a food with the figures it had, already with the new ones. An ingredient is
 * only that food if its name and its figures agree; a recipe whose totals are not the sum of what goes
 * in it was set by hand, and stays as it is.
 */
export function recipesWithFood(recipes: Recipe[], before: SavedFood, after: SavedFood): Recipe[] {
  const { name } = pickedSaved(before).product;
  const line = (food: SavedFood, quantity: number) =>
    diaryEntry({ ...pickedSaved(food), quantity });
  if (same(line(before, 100), line(after, 100))) return [];

  return recipes.flatMap((recipe) => {
    const list = ingredientsOf(recipe);
    if (!list) return [];
    const servings = recipe.servings || 1;
    const total = (items: Ingredient[], key: keyof Figures) =>
      items.reduce((sum, item) => sum + (item[key] || 0), 0) / servings;
    if (!FIGURES.every((key) => close(recipe[TOTALS[key]] || 0, total(list, key)))) return [];

    let changed = false;
    const next = list.map((item) => {
      if (item.product !== name || !same(item, line(before, item.quantity))) return item;
      changed = true;
      const { product, kcal, protein, carbs, fat } = line(after, item.quantity);
      return { ...item, product, kcal, protein, carbs, fat };
    });
    if (!changed) return [];
    return [
      {
        ...recipe,
        description: JSON.stringify(next),
        totalKcal: round(total(next, 'kcal')),
        totalProtein: round(total(next, 'protein')),
        totalCarbs: round(total(next, 'carbs')),
        totalFat: round(total(next, 'fat')),
      },
    ];
  });
}
