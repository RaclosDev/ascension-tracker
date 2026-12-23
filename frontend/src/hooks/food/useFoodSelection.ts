import { useState, useEffect } from 'react';
import { unitPortion } from '../../utils/portionHelper';
import { pickedOff, pickedRecent, pickedSaved, type Picked } from '../../lib/nutrition/pickFood';
import type { SearchProduct } from '../../components/food/FoodPortionEditor';
import type { SavedFoodExtended } from '../../components/food/FoodSearchResultsList';
import type { FoodLog } from '../../types/api';

export function useFoodSelection() {
  const [selectedProduct, setSelectedProduct] = useState<SearchProduct | null>(null);
  const [quantity, setQuantity] = useState(100);
  const [inputMode, setInputMode] = useState<'grams' | 'portions'>('grams');
  useEffect(() => {
    setInputMode(unitPortion(selectedProduct?.portions ?? []) ? 'portions' : 'grams');
  }, [selectedProduct]);

  const open = (picked: Picked) => {
    setSelectedProduct(picked.product);
    setQuantity(picked.quantity);
  };

  return {
    selectedProduct,
    setSelectedProduct,
    quantity,
    setQuantity,
    inputMode,
    setInputMode,
    handleSelectOff: (p: Record<string, unknown>) => open(pickedOff(p)),
    handleSelectRecent: (log: FoodLog) => open(pickedRecent(log)),
    handleSelectSaved: (food: SavedFoodExtended, amount?: number) =>
      open(pickedSaved(food, amount)),
  };
}
