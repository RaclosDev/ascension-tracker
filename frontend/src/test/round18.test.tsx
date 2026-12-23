import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import { NumberInput } from '@/components/ui/number-input';

it('un número que se aplica al salir no pasa por sus primeras cifras', () => {
  const change = vi.fn();
  function Weeks() {
    const [weeks, setWeeks] = useState(4);
    return (
      <NumberInput
        aria-label="Semanas"
        whenLeft
        value={weeks}
        onValueChange={(n) => {
          change(n);
          setWeeks(Math.min(12, n));
        }}
      />
    );
  }
  render(<Weeks />);
  const box = screen.getByLabelText('Semanas');
  fireEvent.change(box, { target: { value: '1' } });
  fireEvent.change(box, { target: { value: '12' } });
  expect(change).not.toHaveBeenCalled();
  fireEvent.blur(box);
  expect(change).toHaveBeenCalledExactlyOnceWith(12);
  expect(box).toHaveValue(12);
  fireEvent.change(box, { target: { value: '' } });
  fireEvent.blur(box);
  expect(box).toHaveValue(12);
});
