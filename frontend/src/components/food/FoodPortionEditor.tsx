import { SegmentedControl } from '../ui/segmented-control';
import { MacroLine } from '../nutrition/MacroLine';
import { QuantityInput } from './QuantityInput';
import { formatNumber } from '../../utils/formatNumber';
import { isPlainAmount, isServing, portionName, roundAmount } from '../../utils/nutritionHelpers';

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
  const hasPortions = basePortion !== null;
  // Una receta solo se cuenta en raciones: sus gramos no son de verdad.
  const serving = isServing(basePortion);
  const baseAmount = basePortion ? basePortion.amount : 100;
  const multiplier = quantity ? Number((quantity / baseAmount).toFixed(2)) : 0;
  const portionLabel = basePortion ? portionName(basePortion.label) : 'ud';

  const setMultiplier = (count: number) => setQuantity(roundAmount(count * baseAmount));
  const factor = (Number(quantity) || 0) / 100;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', height: '100%' }}>
      <div
        style={{
          background: 'var(--bg-secondary)',
          padding: '1.25rem',
          borderRadius: '12px',
        }}
      >
        <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1.1rem' }}>{selectedProduct.name}</h3>
        <MacroLine
          kcal={selectedProduct.kcal}
          protein={selectedProduct.protein}
          carbs={selectedProduct.carbs}
          fat={selectedProduct.fat}
          per={serving ? '/ ración' : '/ 100 g'}
        />
      </div>

      <div className="form-group" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span className="form-label" style={{ margin: 0 }}>
            Cantidad {inputMode === 'grams' ? '(gramos)' : `(${portionLabel})`}
          </span>
          {hasPortions && !serving && (
            <div style={{ width: '160px' }}>
              <SegmentedControl
                options={[
                  { label: 'Gramos', value: 'grams' },
                  { label: 'Porción', value: 'portions' },
                ]}
                value={inputMode}
                onChange={(val: string) => setInputMode(val as 'grams' | 'portions')}
              />
            </div>
          )}
        </div>

        {inputMode === 'grams' || !hasPortions ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
              <QuantityInput
                className="form-input"
                style={{
                  fontSize: '1.2rem',
                  padding: '0.75rem',
                  fontWeight: 600,
                  width: '120px',
                  textAlign: 'center',
                }}
                value={quantity}
                onValueChange={setQuantity}
                autoFocus
                aria-label="Cantidad en gramos"
              />
              <span style={{ fontSize: '1.1rem', color: 'var(--text-secondary)' }}>g</span>
            </div>
            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
              {[-50, -10, 10, 50].map((delta) => (
                <button
                  key={delta}
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ padding: '0.2rem 0.55rem', fontSize: '0.75rem' }}
                  onClick={() => {
                    const current = Number(quantity) || 0;
                    const next = Math.max(0, current + delta);
                    setQuantity(next);
                  }}
                >
                  {delta > 0 ? `+${delta} g` : `${delta} g`}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            <button
              className="btn btn-secondary"
              onClick={() => setMultiplier(Math.max(0, multiplier - 1))}
              style={{
                width: '48px',
                height: '48px',
                fontSize: '1.5rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 0,
              }}
              aria-label="Restar una porción"
            >
              -
            </button>
            <QuantityInput
              className="form-input"
              style={{
                fontSize: '1.2rem',
                padding: '0.75rem',
                fontWeight: 600,
                width: '100px',
                textAlign: 'center',
              }}
              value={multiplier}
              onValueChange={setMultiplier}
              autoFocus
              aria-label="Número de porciones"
            />
            <button
              className="btn btn-secondary"
              onClick={() => setMultiplier(multiplier + 1)}
              style={{
                width: '48px',
                height: '48px',
                fontSize: '1.5rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 0,
              }}
              aria-label="Sumar una porción"
            >
              +
            </button>
            <span style={{ fontSize: '1.1rem', color: 'var(--text-secondary)' }}>
              × {portionLabel}
            </span>
          </div>
        )}
      </div>

      {portions.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.5rem' }}>
          {portions.map((port, idx) => (
            <button
              key={idx}
              className="btn btn-secondary btn-sm"
              onClick={() => setQuantity(port.amount)}
              style={{
                background: quantity === port.amount ? 'var(--color-protein-bg)' : '',
                color: quantity === port.amount ? 'var(--color-protein)' : '',
                borderColor: quantity === port.amount ? 'var(--color-protein)' : '',
              }}
            >
              {serving || isPlainAmount(port.label)
                ? port.label
                : `${port.label} (${formatNumber(port.amount, 1)} g)`}
            </button>
          ))}
        </div>
      )}

      <div style={{ flex: 1 }}></div>

      <div
        style={{
          padding: '1rem',
          background: 'var(--bg-secondary)',
          borderRadius: '12px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '1rem',
        }}
      >
        <div>
          <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Total</div>
          <div style={{ fontSize: '1.2rem', fontWeight: 700 }}>
            {formatNumber((selectedProduct.kcal || 0) * factor)} kcal
          </div>
        </div>
        <div className="tabular-nums" style={{ display: 'flex', gap: '1rem', fontSize: '0.9rem' }}>
          <span>
            <span style={{ color: 'var(--color-protein)' }}>P</span>{' '}
            {formatNumber((selectedProduct.protein || 0) * factor, 1)} g
          </span>
          <span>
            <span style={{ color: 'var(--color-carbs)' }}>H</span>{' '}
            {formatNumber((selectedProduct.carbs || 0) * factor, 1)} g
          </span>
          <span>
            <span style={{ color: 'var(--color-fat)' }}>G</span>{' '}
            {formatNumber((selectedProduct.fat || 0) * factor, 1)} g
          </span>
        </div>
      </div>

      <button
        className="btn btn-primary"
        style={{ width: '100%', padding: '1rem', fontSize: '1.1rem' }}
        disabled={pending}
        aria-busy={pending}
        onClick={onConfirmAdd}
      >
        {confirmLabel}
      </button>
    </div>
  );
}
