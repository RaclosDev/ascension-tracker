import { useState, type InputHTMLAttributes } from 'react';
import { readDecimal, showDecimal } from '../../utils/decimalText';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & {
  /** 0 es «vacío»: el campo se enseña en blanco. */
  value: number;
  onValueChange: (value: number) => void;
};

const show = (value: number) => (value > 0 ? showDecimal(value) : '');

/**
 * Una cantidad con coma decimal. El texto es del campo mientras se teclea («0,» va camino de «0,5»)
 * y solo se reescribe si la cifra cambia desde fuera, con los botones de sumar y restar.
 */
export function QuantityInput({ value, onValueChange, ...rest }: Props) {
  const [text, setText] = useState(() => show(value));
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    // La ración vuelve redondeada a dos decimales: eso no es un cambio de fuera.
    if (Math.abs((Number(readDecimal(text)) || 0) - value) > 0.01) setText(show(value));
  }
  return (
    <input
      autoComplete="off"
      {...rest}
      type="text"
      inputMode="decimal"
      value={text}
      onChange={(event) => {
        const typed = readDecimal(event.target.value);
        if (typed === null) return;
        setText(showDecimal(typed));
        const next = Number(typed) || 0;
        setSeen(next);
        onValueChange(next);
      }}
    />
  );
}
