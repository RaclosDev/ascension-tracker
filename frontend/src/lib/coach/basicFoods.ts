import type { PlannedFood } from './nutritionPlan';
import { PLAIN_FOODS } from '../nutrition/everyday-foods';
import { normalizeText } from '../../utils/searchHelper';

/** They answer at once and without the external food search, which only adds brands. */
const BASIC_FOODS: PlannedFood[] = PLAIN_FOODS.map(({ name, protein, carbs, fat }) => ({
  name,
  protein,
  carbs,
  fat,
}));

/** The basic foods whose name has every word typed, in any order: «pollo pechuga» finds it. */
export function basicFoods(query: string): PlannedFood[] {
  const words = normalizeText(query.trim()).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return BASIC_FOODS.filter((food) => {
    const name = normalizeText(food.name);
    return words.every((word) => name.includes(word));
  });
}
