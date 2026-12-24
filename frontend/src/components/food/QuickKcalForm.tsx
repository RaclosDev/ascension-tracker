import { useEffect, useEffectEvent, useState, type FormEvent } from 'react';
import type { FoodLog } from '../../types/api';
import { logFood } from '../../lib/nutrition/logFood';
import { updateManualFoodForm } from '../../utils/manualFoodForm';
import { GRAMS_PER_SERVING, UNNAMED_FOOD } from '../../utils/nutritionHelpers';
import { MacroFields } from './MacroFields';

const MAX_KCAL = 10_000;
const MAX_GRAMS = 1_000;
const figure = (text: string) => Number(text) || 0;

/** What was eaten, by its kcal alone: straight to the diary as one serving, never to «Mis alimentos». */
export function QuickKcalForm({
  meal,
  mealLabel,
  onLogAdded,
  onWritten,
  onClose,
}: {
  /** Where it goes: day and meal. */
  meal: Record<string, unknown>;
  mealLabel: string;
  onLogAdded?: (saved?: FoodLog[]) => void;
  /** Whether there is something in it that closing would lose. */
  onWritten?: (written: boolean) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [values, setValues] = useState({ kcal: '', protein: '', carbs: '', fat: '' });
  const written = !!name.trim() || Object.values(values).some(Boolean);
  const tell = useEffectEvent((now: boolean) => onWritten?.(now));
  useEffect(() => {
    tell(written);
    return () => tell(false);
  }, [written]);
  const kcal = figure(values.kcal);
  const macros = [values.protein, values.carbs, values.fat].map(figure);
  const tooMuch = kcal > MAX_KCAL || macros.some((grams) => grams > MAX_GRAMS);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!kcal || tooMuch) return;
    const product = name.trim() || UNNAMED_FOOD;
    logFood(
      {
        ...meal,
        product: `${product} · 1 ración`,
        quantity: GRAMS_PER_SERVING,
        kcal,
        protein: macros[0],
        carbs: macros[1],
        fat: macros[2],
      },
      `${product} · ${mealLabel}`,
      onLogAdded,
    );
    onClose();
  };

  return (
    <form className="food-fields food-manual" noValidate onSubmit={submit}>
      <MacroFields
        id="quick"
        legend="En total"
        values={values}
        onChange={(field, value) => setValues((form) => updateManualFoodForm(form, field, value))}
        autoFocus
      />
      {tooMuch && (
        <p role="alert" className="food-field-error">
          Revisa las cifras
        </p>
      )}
      <div>
        <label className="form-label" htmlFor="quick-name">
          Nombre (opcional)
        </label>
        <input
          id="quick-name"
          className="form-input"
          maxLength={200}
          placeholder={UNNAMED_FOOD}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </div>
      <button type="submit" className="btn btn-primary" disabled={!kcal || tooMuch}>
        Añadir a {mealLabel}
      </button>
    </form>
  );
}
