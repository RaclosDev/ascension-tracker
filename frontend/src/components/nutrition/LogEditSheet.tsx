import { Trash2 } from 'lucide-react';
import type { EditingLog } from '../../types/nutrition';
import { isServing, logName, logPortion, validAmount } from '../../utils/nutritionHelpers';
import type { Meal } from '../../types/api';
import { Select } from '../ui/select';
import { AmountEditor } from '../food/AmountEditor';
import { FoodSheet } from '../food/FoodSheet';
import { MacroLine } from './MacroLine';

interface Props {
  log: EditingLog;
  mealName: string;
  /** The day's meals, to move the food to another one. */
  meals: Meal[];
  onMealChange: (index: number) => void;
  mode: 'grams' | 'portions';
  onModeChange: (mode: 'grams' | 'portions') => void;
  onQuantityChange: (quantity: number) => void;
  onSave: () => void;
  onDelete: () => void;
  onClose: () => void;
  /** Mientras se guarda, «Guardar» queda desactivado. */
  saving?: boolean;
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
  onSave,
  onDelete,
  onClose,
  saving = false,
}: Props) {
  const portion = logPortion(log);
  return (
    <FoodSheet
      title={logName(log.product, mealName)}
      pending={saving}
      onClose={onClose}
      actions={
        <button
          type="button"
          className="workout-sheet-close"
          aria-label="Eliminar"
          disabled={saving}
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
          disabled={saving || !validAmount(Number(log.quantity))}
          aria-busy={saving || undefined}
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
        <MacroLine kcal={log.kcal} protein={log.protein} carbs={log.carbs} fat={log.fat} />
      </div>
    </FoodSheet>
  );
}
