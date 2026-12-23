import { fireEvent, render, screen } from '@testing-library/react';
import { chooseOption } from './selectMenu';
import { PowerAttemptsEditor } from '@/components/coach/PowerAttemptsEditor';
import type { SavedFoodExtended } from '@/components/food/FoodSearchResultsList';
import { basicFoods } from '@/lib/coach/basicFoods';
import { EVERYDAY_FOODS } from '@/lib/nutrition/everyday-foods';
import { GENERIC_FOODS } from '@/lib/nutrition/generic-foods';
import { ctrlEnter } from '@/utils/ctrlEnter';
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

it('marcar un intento como válido apunta lo previsto, y nunca pisa lo escrito', () => {
  const attempts = (actualKg: number | null) => [
    {
      lift: 'SQUAT' as const,
      number: 1,
      plannedKg: 150,
      actualKg,
      result: 'PENDING' as const,
      recordAttempt: false,
    },
  ];
  const change = vi.fn();
  const { rerender } = render(
    <PowerAttemptsEditor attempts={attempts(null)} rules="CUSTOM" onChange={change} />,
  );
  const result = () => screen.getByLabelText(/Intento 1 · Resultado/);
  chooseOption(result(), 'VALID');
  expect(change.mock.lastCall?.[0][0]).toMatchObject({ result: 'VALID', actualKg: 150 });
  chooseOption(result(), 'INVALID');
  expect(change.mock.lastCall?.[0][0]).toMatchObject({ result: 'INVALID', actualKg: null });
  rerender(<PowerAttemptsEditor attempts={attempts(147.5)} rules="CUSTOM" onChange={change} />);
  chooseOption(result(), 'VALID');
  expect(change.mock.lastCall?.[0][0]).toMatchObject({ actualKg: 147.5 });
});

it('los alimentos básicos no se repiten y sus kcal salen de sus macros', () => {
  const all = [...(GENERIC_FOODS as unknown as SavedFoodExtended[]), ...EVERYDAY_FOODS];
  expect(new Set(all.map((f) => f.id)).size).toBe(all.length);
  expect(new Set(all.map((f) => f.name.toLowerCase())).size).toBe(all.length);
  for (const { name, kcal = 0, protein = 0, carbs = 0, fat = 0 } of all) {
    const sum = 4 * protein + 4 * carbs + 9 * fat;
    // The fibre is counted as carbs in the table and gives less than the rest.
    expect(Math.abs(sum - kcal), name).toBeLessThanOrEqual(Math.max(16, kcal * 0.18));
  }
  // What the plan of a coach adds up is what the table says.
  for (const food of basicFoods('crudo').concat(basicFoods('cocida')))
    expect(food.carbs, food.name).toBeGreaterThanOrEqual(0);
  expect(basicFoods('caballa')).toHaveLength(1);
  expect(basicFoods('brocoli').map((f) => f.name)).toEqual(['Brócoli', 'Brócoli (cocido)']);
});

it('Ctrl+Enter pulsa el botón de enviar solo si se puede', () => {
  const send = vi.fn((event: React.FormEvent) => event.preventDefault());
  const form = (disabled: boolean) => (
    <form onSubmit={send}>
      <textarea aria-label="Texto" onKeyDown={ctrlEnter} />
      <button type="submit" disabled={disabled}>
        Enviar
      </button>
    </form>
  );
  const { rerender } = render(form(true));
  const box = screen.getByLabelText('Texto');
  fireEvent.keyDown(box, { key: 'Enter', ctrlKey: true });
  rerender(form(false));
  fireEvent.keyDown(box, { key: 'Enter' });
  expect(send).not.toHaveBeenCalled();
  fireEvent.keyDown(box, { key: 'Enter', metaKey: true });
  expect(send).toHaveBeenCalledOnce();
});
