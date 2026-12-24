import type { Recipe } from '../../types/api';
import type { BasePortion } from '../../types/nutrition';
import { GRAMS_PER_SERVING } from '../../utils/nutritionHelpers';

/** What goes in a recipe, as it is kept in its description. */
export interface RecipeIngredient {
  product: string;
  quantity: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  /** Counted in servings, 100 «g» each. */
  serving?: boolean;
}

/** What a recipe is looked for by: its name and what goes in it, not how that is kept. */
export function recipeSearchText({ name, description }: Pick<Recipe, 'name' | 'description'>) {
  let inside = description ?? '';
  try {
    const list: unknown = JSON.parse(inside);
    if (Array.isArray(list))
      inside = list.map((item: Partial<RecipeIngredient> | null) => item?.product ?? '').join(' ');
  } catch {
    // Old recipes may keep their ingredients as plain text.
  }
  return `${name ?? ''} ${inside}`.trim();
}

/** A recipe inside another is not weighed. The ones kept before it was noted down are told by their name. */
export const ingredientPortion = ({
  product,
  serving,
}: Pick<RecipeIngredient, 'product' | 'serving'>): BasePortion | null =>
  (serving ?? product?.endsWith(' (Receta)'))
    ? { label: 'ración', amount: GRAMS_PER_SERVING }
    : null;
