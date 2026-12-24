import { extractPortions, getSanitizedKcal, unitPortion } from '../../utils/portionHelper';
import {
  isPlainAmount,
  isServing,
  logPortion,
  portionName,
  portionPlural,
  recentFood,
  roundAmount,
} from '../../utils/nutritionHelpers';
import { offBrand, offName } from '../../utils/searchHelper';
import { formatNumber } from '../../utils/formatNumber';
import { normalizeString } from '../workout/format';
import type { SearchProduct } from '../../components/food/FoodPortionEditor';
import type { SavedFoodExtended } from '../../components/food/FoodSearchResultsList';
import type { FoodLog } from '../../types/api';

const multiples = (label: string, size: number, times: number[]) =>
  times.map((n) => ({
    label: `${formatNumber(n, 1)} ${portionPlural(label, n)}`,
    amount: size * n,
  }));

/** Las cantidades a un toque de un alimento guardado, según lo que pese su ración. */
function savedPortions(size: number, servingLabel: string | undefined) {
  const unit = servingLabel?.trim().toLowerCase();
  if (unit === 'g' || unit === 'ml')
    return [50, 100, 150, 200, 250].map((amount) => ({ label: `${amount} ${unit}`, amount }));
  // «30 g» como nombre de ración (así lo da Open Food Facts) no dice nada: es «ración».
  const label =
    !servingLabel || isPlainAmount(servingLabel)
      ? servingLabel
        ? 'ración'
        : 'ud'
      : portionName(servingLabel) || 'ud';
  if (unit === 'cda') return multiples(label, size, [1, 2, 3, 4]);
  if (size <= 15) return multiples(label, size, [1, 2, 3, 5, 10, 15]);
  if (size <= 50) return multiples(label, size, [1, 2, 3, 4, 5]);
  return multiples(label, size, [0.5, 1, 2, 3, 4]);
}

/** A food of any list, ready to be written down, and how much of it to start from. */
export interface Picked {
  product: SearchProduct;
  quantity: number;
}

export function pickedOff(p: Record<string, unknown>): Picked {
  const brand = offBrand(p) && ` - ${offBrand(p)}`;
  const nut = (p.nutriments || {}) as Record<string, unknown>;
  const portions = extractPortions(p);
  return {
    product: {
      name: `${offName(p) || 'Producto'}${brand}`,
      category: 'Supermercado',
      kcal: getSanitizedKcal(nut),
      protein: Number(nut['proteins_100g'] ?? nut['proteins'] ?? 0) || 0,
      carbs: Number(nut['carbohydrates_100g'] ?? nut['carbohydrates'] ?? 0) || 0,
      fat: Number(nut['fat_100g'] ?? nut['fat'] ?? 0) || 0,
      portions,
    },
    // Sin peso por unidad se parte de 100 g: el envase entero casi nunca es lo que se come.
    quantity: unitPortion(portions)?.amount ?? 100,
  };
}

export function pickedRecent(log: FoodLog): Picked {
  const q = Number(log.quantity) || 100;
  const portion = logPortion(log);
  return {
    product: {
      // Un plato de la pauta vuelve con su nombre: con «Merienda:» delante contaría como esa comida.
      name: recentFood(log.product).name,
      category: 'Reciente',
      kcal: (Number(log.kcal) || 0) * (100 / q),
      protein: (Number(log.protein) || 0) * (100 / q),
      carbs: (Number(log.carbs) || 0) * (100 / q),
      fat: (Number(log.fat) || 0) * (100 / q),
      portions: portion ? [{ label: `1 ${portion.label}`, amount: portion.amount }] : [],
    },
    quantity: roundAmount(q),
  };
}

export function pickedSaved(food: SavedFoodExtended, amount?: number): Picked {
  const size = food.servingSize && food.servingSize > 0 ? food.servingSize : 0;
  return {
    product: {
      name: food.name + (food.brand && food.brand !== 'Genérico' ? ` (${food.brand})` : ''),
      category: food.brand === 'Genérico' ? 'Básico' : 'Guardado',
      kcal: food.kcalPer100g ?? food.kcal ?? 0,
      protein: food.proteinPer100g ?? food.protein ?? 0,
      carbs: food.carbsPer100g ?? food.carbs ?? 0,
      fat: food.fatPer100g ?? food.fat ?? 0,
      portions: size ? savedPortions(size, food.servingLabel) : [],
    },
    quantity: amount ? roundAmount(amount) : size || 100,
  };
}

/** The line of the diary for this much of a food. */
export function diaryEntry({ product, quantity }: Picked) {
  const of = (per100?: number) => Math.round(((per100 || 0) * quantity) / 10) / 10;
  return {
    product: product.name,
    quantity,
    kcal: of(product.kcal),
    protein: of(product.protein),
    carbs: of(product.carbs),
    fat: of(product.fat),
    portionsJson: product.portions?.length ? JSON.stringify(product.portions) : undefined,
  };
}

/** As it is written down in the diary: «Yogur (Hacendado)». */
export const fullName = ({ name, brand }: SavedFoodExtended) =>
  brand && brand !== 'Genérico' ? `${name} (${brand})` : name || '';

/** The foods by the name the diary gives them; of two called the same, the last one. */
export const byFullName = (foods: SavedFoodExtended[]) =>
  new Map(foods.map((food) => [normalizeString(fullName(food)), food]));

/**
 * The food a line of the diary was, with what it carries today: corrected since, the figures of the line
 * are old. Kcal written down alone, or a dish of the coach's plan, may be called like one and not be it.
 */
export function foodOfLog(log: FoodLog, known: Map<string, SavedFoodExtended>) {
  const { name, servings } = recentFood(log.product);
  const food = servings ? undefined : known.get(normalizeString(name));
  const byServing = isServing(logPortion(log));
  // The AI writes a recipe down in real grams: they are not servings, so the line only knows its own figures.
  if (food?.isRecipe) return byServing ? food : undefined;
  if (!food || !byServing) return food;
  return isServing(logPortion(diaryEntry(pickedSaved(food)))) ? food : undefined;
}
