import { readDecimal, showDecimal } from '../../utils/decimalText';
import { formatNumber } from '../../utils/formatNumber';
import { kcalFromMacros, macrosOverflow } from '../../utils/manualFoodForm';
import '@/styles/food-sheet.css';

type Field = 'kcal' | 'protein' | 'carbs' | 'fat';

const FIELDS: { field: Field; label: string }[] = [
  { field: 'kcal', label: 'Kcal' },
  { field: 'protein', label: 'Proteína' },
  { field: 'carbs', label: 'Hidratos' },
  { field: 'fat', label: 'Grasas' },
];

interface Props {
  /** Start of the field ids. */
  id: string;
  /** What the figures are of: «Por 100 g». */
  legend: string;
  values: Record<Field, string>;
  onChange: (field: Field, value: string) => void;
  disabled?: boolean;
  /** Starts writing in the kcal. */
  autoFocus?: boolean;
}

/** Kcal and the three macros of a food, in one row. */
export function MacroFields({ id, legend, values, onChange, disabled, autoFocus }: Props) {
  const expected = Number(kcalFromMacros(values));
  const written = Number(values.kcal.replace(',', '.'));
  // Alcohol adds and fibre takes away, so it only offers the other figure, and only far from it.
  const off =
    values.kcal !== '' &&
    // Over 100 g the macros themselves are wrong, and the form says so.
    !macrosOverflow(
      ...((['protein', 'carbs', 'fat'] as const).map(
        (key) => Number(values[key].replace(',', '.')) || 0,
      ) as [number, number, number]),
    ) &&
    expected > 0 &&
    Math.abs(written - expected) > Math.max(50, expected * 0.35);
  return (
    <fieldset className="food-macros" disabled={disabled}>
      <legend>{legend}</legend>
      {FIELDS.map(({ field, label }) => (
        <div key={field}>
          <label className="form-label" htmlFor={`${id}-${field}`}>
            {label}
          </label>
          <input
            id={`${id}-${field}`}
            inputMode="decimal"
            autoComplete="off"
            autoFocus={autoFocus && field === 'kcal'}
            className="form-input"
            placeholder="0"
            value={showDecimal(values[field])}
            onChange={(event) => {
              const value = readDecimal(event.target.value);
              if (value !== null) onChange(field, value);
            }}
            // Left empty, the kcal come from the macros again.
            onBlur={() => {
              if (field === 'kcal' && values.kcal === '') onChange('protein', values.protein);
            }}
          />
        </div>
      ))}
      {off && (
        <button
          type="button"
          className="food-macros-fix"
          onClick={() => onChange('kcal', String(expected))}
        >
          Por los macros salen {formatNumber(expected)} kcal · <b>Usar</b>
        </button>
      )}
    </fieldset>
  );
}
