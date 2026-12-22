import '../../styles/my-foods.css';
import { AmountEditor } from './AmountEditor';
import { MacroLine } from '../nutrition/MacroLine';
import { formatNumber } from '../../utils/formatNumber';
import { isPlainAmount, isServing, portionName, validAmount } from '../../utils/nutritionHelpers';

export interface SearchProduct {
  name: string;
  category: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  portions?: Array<{ label: string; amount: number }>;
}

interface FoodPortionEditorProps {
  pending?: boolean;
  selectedProduct: SearchProduct;
  quantity: number;
  setQuantity: (val: number) => void;
  inputMode: 'grams' | 'portions';
  setInputMode: (mode: 'grams' | 'portions') => void;
  onConfirmAdd: () => void;
  confirmLabel?: string;
}

export function FoodPortionEditor({
  pending = false,
  selectedProduct,
  quantity,
  setQuantity,
  inputMode,
  setInputMode,
  onConfirmAdd,
  confirmLabel = 'Añadir a mi registro',
}: FoodPortionEditorProps) {
  const portions = selectedProduct.portions || [];
  const basePortion =
    portions.find((p) => p.label.startsWith('1 ')) ||
    portions.find((p) => !isPlainAmount(p.label)) ||
    null;
  const serving = isServing(basePortion);
  const factor = (Number(quantity) || 0) / 100;

  return (
    <div className="food-portion">
      <div className="food-portion-name">
        <h3>{selectedProduct.name}</h3>
        <MacroLine
          kcal={selectedProduct.kcal}
          protein={selectedProduct.protein}
          carbs={selectedProduct.carbs}
          fat={selectedProduct.fat}
          per={serving ? '/ ración' : '/ 100 g'}
        />
      </div>

      <AmountEditor
        quantity={quantity}
        onChange={setQuantity}
        portion={
          basePortion && { amount: basePortion.amount, label: portionName(basePortion.label) }
        }
        serving={serving}
        mode={inputMode}
        onModeChange={setInputMode}
      />

      {portions.length > 0 && (
        <div className="food-portion-picks">
          {portions.map((port, idx) => (
            <button
              key={idx}
              type="button"
              className="mf-chip"
              aria-pressed={quantity === port.amount}
              onClick={() => setQuantity(port.amount)}
            >
              {serving || isPlainAmount(port.label)
                ? port.label
                : `${port.label} (${formatNumber(port.amount, 1)} g)`}
            </button>
          ))}
        </div>
      )}

      <div className="food-portion-end">
        <div className="food-portion-total tabular-nums" hidden={!validAmount(quantity)}>
          <strong>{formatNumber((selectedProduct.kcal || 0) * factor)} kcal</strong>
          <span data-macro="protein">
            <abbr title="Proteína">P</abbr>{' '}
            {formatNumber((selectedProduct.protein || 0) * factor, 1)} g
          </span>
          <span data-macro="carbs">
            <abbr title="Hidratos">H</abbr> {formatNumber((selectedProduct.carbs || 0) * factor, 1)}{' '}
            g
          </span>
          <span data-macro="fat">
            <abbr title="Grasa">G</abbr> {formatNumber((selectedProduct.fat || 0) * factor, 1)} g
          </span>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          disabled={pending || !validAmount(quantity)}
          aria-busy={pending}
          onClick={onConfirmAdd}
        >
          {confirmLabel}
        </button>
      </div>
    </div>
  );
}
