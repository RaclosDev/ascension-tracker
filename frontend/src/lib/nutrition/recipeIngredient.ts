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

/** A recipe inside another is not weighed. The ones kept before it was noted down are told by their name. */
export const ingredientPortion = ({
  product,
  serving,
}: Pick<RecipeIngredient, 'product' | 'serving'>): BasePortion | null =>
  (serving ?? product?.endsWith(' (Receta)'))
    ? { label: 'ración', amount: GRAMS_PER_SERVING }
    : null;
