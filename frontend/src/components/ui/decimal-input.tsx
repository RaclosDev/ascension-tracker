import { useState, type InputHTMLAttributes } from 'react';

const show = (value: number | null | undefined) =>
  value == null || Number.isNaN(value) ? '' : String(value).replace('.', ',');

/** Reads what was typed with a comma or a point; anything else is not a number yet. */
function read(text: string): number | null | undefined {
  const clean = text.trim().replace(',', '.');
  if (clean === '') return null;
  if (!/^\d+(\.\d*)?$/.test(clean)) return undefined;
  return Number(clean);
}

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & {
  value: number | null | undefined;
  onChange: (value: number | null) => void;
};

/**
 * A figure with decimals written the way the rest of the app shows it: with a comma. A native
 * number field follows the browser's own locale and would print «112.5» beside «117,5 kg».
 */
export function DecimalInput({ value, onChange, onBlur, ...rest }: Props) {
  // While the field is being typed in it keeps the text as written («112,» is on its way to «112,5»).
  const [typing, setTyping] = useState<string | null>(null);
  return (
    <input
      {...rest}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      value={typing ?? show(value)}
      onChange={(event) => {
        const text = event.target.value;
        const parsed = read(text);
        if (parsed === undefined) return;
        setTyping(text);
        onChange(parsed);
      }}
      onBlur={(event) => {
        setTyping(null);
        onBlur?.(event);
      }}
    />
  );
}
