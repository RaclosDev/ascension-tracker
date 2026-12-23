import { useState, useEffect } from 'react';
import { extractPortions, getSanitizedKcal, unitPortion } from '../../utils/portionHelper';
import {
  isPlainAmount,
  logPortion,
  portionName,
  portionPlural,
  recentFood,
  roundAmount,
} from '../../utils/nutritionHelpers';
import { offBrand, offName } from '../../utils/searchHelper';
import { formatNumber } from '../../utils/formatNumber';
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

export function useFoodSelection() {
  const [selectedProduct, setSelectedProduct] = useState<SearchProduct | null>(null);
  const [quantity, setQuantity] = useState(100);
  const [inputMode, setInputMode] = useState<'grams' | 'portions'>('grams');
  useEffect(() => {
    setInputMode(unitPortion(selectedProduct?.portions ?? []) ? 'portions' : 'grams');
  }, [selectedProduct]);

  const handleSelectOff = (p: Record<string, unknown>) => {
    const name = offName(p) || 'Producto';
    const brand = offBrand(p) && ` - ${offBrand(p)}`;
    const nut = (p.nutriments || {}) as Record<string, unknown>;

    const portions = extractPortions(p);

    setSelectedProduct({
      name: `${name}${brand}`,
      category: 'Supermercado',
      kcal: getSanitizedKcal(nut),
      protein: Number(nut['proteins_100g'] ?? nut['proteins'] ?? 0) || 0,
      carbs: Number(nut['carbohydrates_100g'] ?? nut['carbohydrates'] ?? 0) || 0,
      fat: Number(nut['fat_100g'] ?? nut['fat'] ?? 0) || 0,
      portions: portions,
    });

    // Sin peso por unidad se parte de 100 g: el envase entero casi nunca es lo que se come.
    setQuantity(unitPortion(portions)?.amount ?? 100);
  };

  const handleSelectRecent = (log: FoodLog) => {
    const q = Number(log.quantity) || 100;
    const portion = logPortion(log);
    setSelectedProduct({
      // Un plato de la pauta vuelve con su nombre: con «Merienda:» delante contaría como esa comida.
      name: recentFood(log.product).name,
      category: 'Reciente',
      kcal: (Number(log.kcal) || 0) * (100 / q),
      protein: (Number(log.protein) || 0) * (100 / q),
      carbs: (Number(log.carbs) || 0) * (100 / q),
      fat: (Number(log.fat) || 0) * (100 / q),
      portions: portion ? [{ label: `1 ${portion.label}`, amount: portion.amount }] : [],
    });
    setQuantity(roundAmount(q));
  };

  const handleSelectSaved = (food: SavedFoodExtended & { image?: string }, amount?: number) => {
    const portions =
      food.servingSize && food.servingSize > 0
        ? savedPortions(food.servingSize, food.servingLabel)
        : [];

    setSelectedProduct({
      name: food.name + (food.brand && food.brand !== 'Genérico' ? ` (${food.brand})` : ''),
      category: food.brand === 'Genérico' ? 'Básico' : 'Guardado',
      kcal: food.kcalPer100g ?? food.kcal ?? 0,
      protein: food.proteinPer100g ?? food.protein ?? 0,
      carbs: food.carbsPer100g ?? food.carbs ?? 0,
      fat: food.fatPer100g ?? food.fat ?? 0,
      portions: portions,
    });

    setQuantity(
      amount
        ? roundAmount(amount)
        : food.servingSize && food.servingSize > 0
          ? food.servingSize
          : 100,
    );
  };

  return {
    selectedProduct,
    setSelectedProduct,
    quantity,
    setQuantity,
    inputMode,
    setInputMode,
    handleSelectOff,
    handleSelectRecent,
    handleSelectSaved,
  };
}
