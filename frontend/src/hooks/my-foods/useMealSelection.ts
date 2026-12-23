import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { foodSaved } from '../../lib/nutrition/invalidateDiary';
import { logFoods } from '../../lib/nutrition/logFood';
import toast from 'react-hot-toast';
import { SavedFood } from '../../types/api';
import { getLocalDateString } from '../../utils/dateHelper';

export function useMealSelection(savedFoods: SavedFood[]) {
  const queryClient = useQueryClient();
  const [picked, setSelectedFoods] = useState<Set<number>>(new Set());
  // One deleted since, from its own sheet or its row, no longer counts.
  const selectedFoods = useMemo(
    () => new Set(savedFoods.flatMap(({ id }) => (id !== undefined && picked.has(id) ? [id] : []))),
    [picked, savedFoods],
  );
  const [isMealSelectorOpen, setIsMealSelectorOpen] = useState(false);
  const [mealSelectorDate, setMealSelectorDate] = useState(getLocalDateString());
  const [bulkQuantities, setBulkQuantities] = useState<Record<number, number>>({});

  const toggleFoodSelection = (id: number) => {
    const next = new Set(selectedFoods);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedFoods(next);
  };

  const openMealSelector = () => {
    const initial: Record<number, number> = {};
    Array.from(selectedFoods).forEach((id) => {
      const food = savedFoods.find((f) => f.id === id);
      if (food) initial[id] = (food.servingSize || 0) > 0 ? food.servingSize! : 100;
    });
    setBulkQuantities(initial);
    setMealSelectorDate(getLocalDateString());
    setIsMealSelectorOpen(true);
  };

  const handleBulkAddToMeal = (mealIndex: number, mealKey?: string) => {
    if (selectedFoods.size === 0) return;
    const foodsToAdd = savedFoods.filter((f) => f.id !== undefined && selectedFoods.has(f.id));
    const quantityOf = (id: number) => bulkQuantities[id] ?? 100;
    const blank = foodsToAdd.find((food) => !(quantityOf(food.id!) > 0));
    if (blank) {
      toast.error(`Indica cuántos gramos de ${blank.name}`);
      return;
    }
    logFoods(
      foodsToAdd.map((food) => {
        const qty = quantityOf(food.id!);
        const factor = qty / 100.0;
        return {
          date: mealSelectorDate,
          mealIndex,
          mealKey,
          product: food.name + (food.brand ? ` (${food.brand})` : ''),
          quantity: qty,
          kcal: food.kcalPer100g * factor,
          protein: food.proteinPer100g * factor,
          carbs: food.carbsPer100g * factor,
          fat: food.fatPer100g * factor,
        };
      }),
      foodsToAdd.length === 1 ? 'Añadido al diario' : `${foodsToAdd.length} añadidos al diario`,
      foodSaved(queryClient),
    );
    setSelectedFoods(new Set());
    setIsMealSelectorOpen(false);
  };

  const clearSelection = () => setSelectedFoods(new Set());

  return {
    selectedFoods,
    setSelectedFoods,
    toggleFoodSelection,
    isMealSelectorOpen,
    setIsMealSelectorOpen,
    mealSelectorDate,
    setMealSelectorDate,
    bulkQuantities,
    setBulkQuantities,
    handleBulkAddToMeal,
    openMealSelector,
    clearSelection,
  };
}
