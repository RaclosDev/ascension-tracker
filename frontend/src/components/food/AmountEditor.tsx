import { Minus, Plus } from 'lucide-react';
import { formatNumber } from '../../utils/formatNumber';
import { MAX_AMOUNT, portionPlural, roundAmount } from '../../utils/nutritionHelpers';
import { SegmentedControl } from '../ui/segmented-control';
import { QuantityInput } from './QuantityInput';
import '@/styles/food-sheet.css';

type Mode = 'grams' | 'portions';

interface Props {
  quantity: number;
  onChange: (quantity: number) => void;
  /** Grams of one portion and what it is called; null if the food is only counted in grams. */
  portion: { amount: number; label: string } | null;
  /** A recipe is only counted in servings: its grams are not real. */
  serving: boolean;
  mode: Mode;
  onModeChange: (mode: Mode) => void;
}

/** The field is as wide as its figure, so the unit stays beside it. */
const widthOf = (value: number) => ({
  width: `${Math.max(2, String(roundAmount(value)).length) * 0.47 + 0.25}em`,
});

/** How much of a food: in grams or in portions. */
export function AmountEditor({ quantity, onChange, portion, serving, mode, onModeChange }: Props) {
  const grams = !portion || (mode === 'grams' && !serving);
  const count = portion && quantity ? Number((quantity / portion.amount).toFixed(2)) : 0;
  const setCount = (next: number) => onChange(roundAmount(next * (portion?.amount ?? 1)));

  return (
    <div className="food-amount">
      {portion && !serving && (
        <SegmentedControl
          options={[
            { label: 'Gramos', value: 'grams' },
            { label: 'Porción', value: 'portions' },
          ]}
          value={mode}
          onChange={(value: string) => onModeChange(value as Mode)}
        />
      )}
      {grams ? (
        <>
          <div className="food-amount-figure">
            <QuantityInput
              className="food-amount-input"
              aria-label="Cantidad en gramos"
              style={widthOf(quantity)}
              value={quantity}
              onValueChange={onChange}
            />
            <span>g</span>
          </div>
          <div className="food-amount-steps">
            {[-50, -10, 10, 50].map((delta) => (
              <button
                key={delta}
                type="button"
                className="btn btn-secondary"
                onClick={() => onChange(Math.max(0, (Number(quantity) || 0) + delta))}
              >
                {delta > 0 ? `+${delta} g` : `${delta} g`}
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className="food-amount-count">
          <button
            type="button"
            className="food-amount-step"
            aria-label="Restar una porción"
            onClick={() => setCount(Math.max(0, count - 1))}
          >
            <Minus size={20} aria-hidden="true" />
          </button>
          <div className="food-amount-figure">
            <QuantityInput
              className="food-amount-input"
              aria-label="Número de porciones"
              style={widthOf(count)}
              value={count}
              onValueChange={setCount}
            />
            <span>{portionPlural(portion.label, count)}</span>
          </div>
          <button
            type="button"
            className="food-amount-step"
            aria-label="Sumar una porción"
            onClick={() => setCount(count + 1)}
          >
            <Plus size={20} aria-hidden="true" />
          </button>
        </div>
      )}
      {quantity > MAX_AMOUNT && (
        <p className="food-amount-over" role="alert">
          Máximo {formatNumber(Math.floor(grams ? MAX_AMOUNT : MAX_AMOUNT / portion.amount))}
          {grams ? ' g' : ''}
        </p>
      )}
    </div>
  );
}
