import { FoodSheet } from '../food/FoodSheet';
import { QueryErrorNotice } from '../QueryErrorNotice';
import React, { useMemo } from 'react';
import { MealIcon } from '../MealIcon';
import { useQuery } from '@tanstack/react-query';
import api from '../../api/client';
import { Meal, SavedFood } from '../../types/api';
import { DatePicker } from '@/components/ui/date-picker';
import { QuantityInput } from '../food/QuantityInput';

interface MealSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedFoods: Set<number>;
  savedFoods: SavedFood[];
  bulkQuantities: Record<string, number>;
  setBulkQuantities: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  mealSelectorDate: string;
  setMealSelectorDate: (date: string) => void;
  isAddingToMeal: boolean;
  handleBulkAddToMeal: (mealIndex: number, mealKey?: string) => void;
}

export default function MealSelectorModal({
  isOpen,
  onClose,
  selectedFoods,
  savedFoods,
  bulkQuantities,
  setBulkQuantities,
  mealSelectorDate,
  setMealSelectorDate,
  isAddingToMeal,
  handleBulkAddToMeal,
}: MealSelectorModalProps) {
  const foodMap = useMemo(() => new Map(savedFoods.map((f) => [f.id, f])), [savedFoods]);

  const {
    data: userMeals = [],
    isError,
    isLoading,
    isFetching,
    refetch,
  } = useQuery<Meal[]>({
    queryKey: ['userMeals'],
    queryFn: async () => {
      const res = await api.get('/nutrition/meals');
      return (res.data || []).sort((a: Meal, b: Meal) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    },
    enabled: isOpen,
  });

  if (!isOpen) return null;

  return (
    <FoodSheet title="Añadir al diario" onClose={onClose} pending={isAddingToMeal}>
      <div className="food-fields">
        {isError && <QueryErrorNotice retry={refetch} pending={isFetching} />}
        {isLoading && <p role="status">Cargando comidas…</p>}
        {!isLoading && !isError && userMeals.length === 0 && (
          <p>No hay comidas configuradas. Crea una en Ajustes para continuar.</p>
        )}
        <div>
          <label htmlFor="meal-selector-modal-fecha" className="form-label">
            Fecha
          </label>
          <DatePicker
            id="meal-selector-modal-fecha"
            className="form-input"
            value={mealSelectorDate}
            onChange={setMealSelectorDate}
          />
        </div>

        <ul className="recipe-rows food-bulk-rows">
          {Array.from(selectedFoods).map((id) => {
            const food = foodMap.get(id);
            if (!food) return null;
            return (
              <li key={id}>
                <span className="recipe-row-main">
                  <strong>{food.name}</strong>
                </span>
                <span className="recipe-row-amount">
                  <QuantityInput
                    className="form-input"
                    aria-label={`Cantidad en gramos para ${food.name}`}
                    value={bulkQuantities[id] ?? 100}
                    onValueChange={(n) => setBulkQuantities((prev) => ({ ...prev, [id]: n }))}
                  />
                  g
                </span>
              </li>
            );
          })}
        </ul>

        <div>
          <span id="meal-selector-meal" className="form-label">
            ¿A qué comida?
          </span>
          <div role="group" aria-labelledby="meal-selector-meal" className="food-meal-picks">
            {userMeals.map((m, idx) => (
              <button
                key={m.id || idx}
                type="button"
                onClick={() => handleBulkAddToMeal(idx, m.mealKey)}
                disabled={isAddingToMeal}
                className="btn btn-secondary"
              >
                <MealIcon iconString={m.icon || m.name} className="w-4 h-4 shrink-0" />
                <span className="truncate">{m.name}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </FoodSheet>
  );
}
