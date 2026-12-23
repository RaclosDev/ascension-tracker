import { Trash2 } from 'lucide-react';
import type { EditingLog } from '../../types/nutrition';
import { isServing, logName, logPortion, validAmount } from '../../utils/nutritionHelpers';
import { formatNumber } from '../../utils/formatNumber';
import type { Meal } from '../../types/api';
import { Select } from '../ui/select';
import { AmountEditor } from '../food/AmountEditor';
import { QuantityInput } from '../food/QuantityInput';
import { FoodSheet } from '../food/FoodSheet';
import { MacroLine } from './MacroLine';

const MAX_LOG_KCAL = 10_000;

interface Props {
  log: EditingLog;
  mealName: string;
  /** The day's meals, to move the food to another one. */
  meals: Meal[];
  onMealChange: (index: number) => void;
  mode: 'grams' | 'portions';
  onModeChange: (mode: 'grams' | 'portions') => void;
  onQuantityChange: (quantity: number) => void;
  /** The kcal of what was logged by servings, whose figures were typed by hand. */
  onKcalChange: (kcal: number) => void;
  onSave: () => void;
  onDelete: () => void;
  onClose: () => void;
}

/** A food of the diary, open to change how much of it was eaten or to take it out. */
export function LogEditSheet({
  log,
  mealName,
  meals,
  onMealChange,
  mode,
  onModeChange,
  onQuantityChange,
  onKcalChange,
  onSave,
  onDelete,
  onClose,
}: Props) {
  const portion = logPortion(log);
  const amount = validAmount(Number(log.quantity));
  const problem = !amount
    ? null
    : log.kcal > MAX_LOG_KCAL
      ? `Como mucho, ${formatNumber(MAX_LOG_KCAL)} kcal`
      : // Left blank, it is not a plate of 0 kcal.
        isServing(portion) && !(log.kcal > 0)
        ? 'Indica las kcal'
        : null;
  return (
    <FoodSheet
      title={logName(log.product, mealName)}
      onClose={onClose}
      actions={
        <button
          type="button"
          className="workout-sheet-close"
          aria-label="Eliminar"
          onClick={onDelete}
        >
          <Trash2 size={18} aria-hidden="true" />
        </button>
      }
      footer={
        <button
          type="button"
          className="btn btn-primary"
          onClick={onSave}
          disabled={!amount || !!problem}
        >
          Guardar
        </button>
      }
    >
      <div className="food-log-edit">
        <AmountEditor
          quantity={log.quantity}
          onChange={onQuantityChange}
          portion={portion}
          serving={isServing(portion)}
          mode={mode}
          onModeChange={onModeChange}
        />
        {isServing(portion) && (
          <label className="food-log-kcal" htmlFor="log-kcal">
            Kcal
            <QuantityInput
              id="log-kcal"
              className="form-input"
              value={Math.round(log.kcal)}
              onValueChange={onKcalChange}
              aria-invalid={!!problem || undefined}
            />
          </label>
        )}
        {problem && (
          <p role="alert" className="food-field-error">
            {problem}
          </p>
        )}
        {meals.length > 1 && (
          <Select
            className="form-input"
            aria-label="Comida del registro"
            value={meals.findIndex((meal, i) =>
              log.mealKey ? meal.mealKey === log.mealKey : i === log.mealIndex,
            )}
            onChange={(e) => onMealChange(Number(e.target.value))}
          >
            {!meals.some((meal, i) =>
              log.mealKey ? meal.mealKey === log.mealKey : i === log.mealIndex,
            ) && <option value={-1}>Sin asignar</option>}
            {meals.map((meal, i) => (
              <option key={meal.mealKey ?? meal.id ?? i} value={i}>
                {meal.name}
              </option>
            ))}
          </Select>
        )}
        <MacroLine
          kcal={log.kcal}
          protein={log.protein}
          carbs={log.carbs}
          fat={log.fat}
          only={isServing(portion) ? 'macros' : undefined}
        />
      </div>
    </FoodSheet>
  );
}
