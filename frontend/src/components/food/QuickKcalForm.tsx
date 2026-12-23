import { useRef, useState, type FormEvent } from 'react';
import toast from 'react-hot-toast';
import { apiErrorMessage } from '../../lib/coach/api';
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
  onClose,
}: {
  /** Where it goes: day and meal. */
  meal: Record<string, unknown>;
  mealLabel: string;
  onLogAdded?: () => void;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [values, setValues] = useState({ kcal: '', protein: '', carbs: '', fat: '' });
  const [pending, setPending] = useState(false);
  const sending = useRef(false);
  const kcal = figure(values.kcal);
  const macros = [values.protein, values.carbs, values.fat].map(figure);
  const tooMuch = kcal > MAX_KCAL || macros.some((grams) => grams > MAX_GRAMS);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (sending.current || !kcal || tooMuch) return;
    sending.current = true;
    setPending(true);
    const product = name.trim() || UNNAMED_FOOD;
    try {
      await logFood(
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
      onLogAdded?.();
      onClose();
    } catch (error) {
      toast.error(apiErrorMessage(error, 'No se ha podido guardar'));
    } finally {
      sending.current = false;
      setPending(false);
    }
  };

  return (
    <form className="food-fields food-manual" noValidate onSubmit={submit}>
      <MacroFields
        id="quick"
        legend="En total"
        values={values}
        onChange={(field, value) => setValues((form) => updateManualFoodForm(form, field, value))}
        disabled={pending}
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
      <button
        type="submit"
        className="btn btn-primary"
        disabled={pending || !kcal || tooMuch}
        aria-busy={pending}
      >
        Añadir a {mealLabel}
      </button>
    </form>
  );
}
