import { readDecimal, showDecimal } from '../../utils/decimalText';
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
}

/** Kcal and the three macros of a food, in one row. */
export function MacroFields({ id, legend, values, onChange, disabled }: Props) {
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
    </fieldset>
  );
}
