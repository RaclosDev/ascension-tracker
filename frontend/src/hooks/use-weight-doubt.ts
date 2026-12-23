import { useCallback, useRef, useState } from 'react';
import { askWeight, farFromLast } from '../utils/weightHelper';

/** «Guardar igual» comes up where «Guardar» was: a double tap must not answer what nobody has read. */
const READ_MS = 600;

/** Asks once about a weight far from the last one. `clear` it when the figure is edited. */
export function useWeightDoubt() {
  const [doubt, setDoubt] = useState<string | null>(null);
  const since = useRef(0);
  const clear = useCallback(() => setDoubt(null), []);
  /** Whether the weight can be saved now; when it cannot, the question is on screen. */
  const passes = useCallback(
    (value: number, date: string, known: readonly { date: string; weight: number }[]) => {
      if (doubt) {
        if (performance.now() - since.current < READ_MS) return false;
        setDoubt(null);
        return true;
      }
      const last = farFromLast(value, date, known);
      if (last === null) return true;
      since.current = performance.now();
      setDoubt(askWeight(value, last));
      return false;
    },
    [doubt],
  );
  return { doubt, clear, passes };
}
