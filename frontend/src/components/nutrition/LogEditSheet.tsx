import { Trash2 } from 'lucide-react';
import type { EditingLog } from '../../types/nutrition';
import { isServing, logName, logPortion, validAmount } from '../../utils/nutritionHelpers';
import { AmountEditor } from '../food/AmountEditor';
import { FoodSheet } from '../food/FoodSheet';
import { MacroLine } from './MacroLine';

interface Props {
  log: EditingLog;
  mealName: string;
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
        <MacroLine kcal={log.kcal} protein={log.protein} carbs={log.carbs} fat={log.fat} />
      </div>
    </FoodSheet>
  );
}
