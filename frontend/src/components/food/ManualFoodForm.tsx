import { isAxiosError } from 'axios';
import { logFood } from '@/lib/nutrition/logFood';
import { askField } from '@/utils/askField';
import React, { useRef } from 'react';
import api from '../../api/client';
import toast from 'react-hot-toast';
import type { FoodLog } from '../../types/api';
import { getLocalDateString } from '../../utils/dateHelper';
import { foodProblem, foodTextMax, kcalFromMacros, noFigures } from '../../utils/manualFoodForm';
import { validAmount } from '../../utils/nutritionHelpers';
import { MacroFields } from './MacroFields';
import { QuantityInput } from './QuantityInput';

const BASE_GRAMS = 100;

interface ManualFoodFormProps {
  manualForm: {
    name: string;
    brand: string;
    kcal: string;
    protein: string;
    carbs: string;
    fat: string;
  };
  updateManualForm: (field: string, value: string) => void;
  quantity: number | string;
  setQuantity: (qty: number) => void;
  ocrLoading: boolean;
  date?: string;
  selectedMealIndex: number | string;
  selectedMealKey?: string;
  /** The meal it is logged in, to say so. */
  mealLabel: string;
  onLogAdded?: (saved?: FoodLog[]) => void;
  onCustomAdd?: (foodObj: {
    product: string;
    quantity: number;
    kcal: number;
    protein: number;
    carbs: number;
    fat: number;
    [key: string]: unknown;
  }) => void;
  onClose: () => void;
}

export default function ManualFoodForm({
  manualForm,
  updateManualForm,
  quantity,
  setQuantity,
  ocrLoading,
  date,
  selectedMealIndex,
  selectedMealKey,
  mealLabel,
  onLogAdded,
  onCustomAdd,
  onClose,
}: ManualFoodFormProps) {
  const submitted = useRef(false);
  const blank = noFigures(manualForm);
  const problem = foodProblem(manualForm);
  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (submitted.current) return;
    if (!manualForm.name.trim()) {
      askField(document.getElementById('food-name'));
      return;
    }

    const qty = Number(quantity);
    if (!validAmount(qty) || blank) return;
    const factor = qty / BASE_GRAMS;
    const kcalPer100 = Number(manualForm.kcal || kcalFromMacros(manualForm) || '0');
    const pPer100 = Number(manualForm.protein || '0');
    const cPer100 = Number(manualForm.carbs || '0');
    const fPer100 = Number(manualForm.fat || '0');

    if (
      ![kcalPer100, pPer100, cPer100, fPer100].every(
        (value) => Number.isFinite(value) && value >= 0,
      )
    ) {
      toast.error('Los valores nutricionales deben ser positivos o cero.');
      return;
    }
    if (problem) return;
    const productName =
      manualForm.name.trim() + (manualForm.brand.trim() ? ` (${manualForm.brand.trim()})` : '');

    const effectiveDate = date || getLocalDateString();
    const logEntry = {
      date: effectiveDate,
      mealIndex: Number(selectedMealIndex) || 0,
      mealKey: selectedMealKey,
      product: productName,
      quantity: qty,
      kcal: Number((kcalPer100 * factor).toFixed(1)),
      protein: Number((pPer100 * factor).toFixed(1)),
      carbs: Number((cPer100 * factor).toFixed(1)),
      fat: Number((fPer100 * factor).toFixed(1)),
    };

    if (onCustomAdd) {
      onCustomAdd(logEntry);
      onClose();
      return;
    }

    submitted.current = true;
    logFood(logEntry, `Añadido a ${mealLabel}`, onLogAdded);
    const myFoodDto = {
      name: manualForm.name.trim(),
      brand: manualForm.brand.trim() || '',
      kcalPer100g: kcalPer100,
      proteinPer100g: pPer100,
      carbsPer100g: cPer100,
      fatPer100g: fPer100,
      servingSize: null,
      servingLabel: null,
    };
    void api.post('/nutrition/my-foods', myFoodDto).then(
      () => onLogAdded?.(),
      (err: unknown) => {
        // Without a network the diary entry waits here, and that has been said already.
        if (isAxiosError(err) && !err.response) return;
        toast.error('No se ha podido guardar en Mis alimentos.');
      },
    );
    onClose();
  };

  return (
    <form className="food-fields food-manual" noValidate onSubmit={handleManualSubmit}>
      <div>
        <label className="form-label" htmlFor="food-name">
          Nombre
        </label>
        <input
          id="food-name"
          type="text"
          className="form-input"
          maxLength={foodTextMax(manualForm.brand)}
          value={manualForm.name}
          onChange={(e) => updateManualForm('name', e.target.value)}
          autoFocus
          required
        />
      </div>

      {ocrLoading && (
        <p className="food-reading" role="status">
          <span className="spinner" aria-hidden="true" /> Leyendo la etiqueta…
        </p>
      )}
      <MacroFields
        id="food"
        legend="Por 100 g"
        values={manualForm}
        onChange={updateManualForm}
        disabled={ocrLoading}
      />
      {problem && (
        <p role="alert" className="food-field-error">
          {problem}
        </p>
      )}

      <div className="food-field-short">
        <label className="form-label" htmlFor="food-portion">
          Cantidad (g)
        </label>
        <QuantityInput
          id="food-portion"
          className="form-input"
          value={Number(quantity) || 0}
          onValueChange={setQuantity}
        />
      </div>

      <button
        type="submit"
        disabled={blank || !!problem || !validAmount(Number(quantity))}
        className="btn btn-primary"
      >
        Guardar alimento
      </button>
    </form>
  );
}
