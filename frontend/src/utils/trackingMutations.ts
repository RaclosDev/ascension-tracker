import type { DayData } from '../types/tracking';
import { formatNumber } from './formatNumber';
import { parseSafeWeight, WEIGHT_RANGE } from './weightHelper';

export const MAX_STEPS = 100_000;

/** Los pasos tal como se teclean, sin el punto (o el espacio) de los miles. */
export const readSteps = (text: string): string => {
  const value = text.trim();
  return /^\d{1,3}([. ]\d{3})+$/.test(value) ? value.replace(/[. ]/g, '') : value;
};

/** `current`: what the day already had, kept as it is even if it is out of today's limits. */
export function parseTrackingInputs(
  weightInput: string,
  stepsInput: string,
  current?: Pick<DayData, 'weight' | 'steps'>,
): Pick<DayData, 'weight' | 'steps'> {
  const weightText = weightInput.trim();
  const sameWeight =
    current?.weight != null && Number(weightText.replace(',', '.')) === current.weight;
  const weight = sameWeight
    ? current.weight
    : weightText === ''
      ? null
      : parseSafeWeight(weightText);
  if (weightText !== '' && (weight === null || !/^\d+(?:[.,]\d+)?$/.test(weightText))) {
    throw new Error(WEIGHT_RANGE);
  }
  // «8.000» son ocho mil pasos.
  const stepsText = readSteps(stepsInput);
  const steps = stepsText === '' ? null : Number(stepsText);
  if (steps !== null && !/^\d+$/.test(stepsText)) {
    throw new Error('Escribe los pasos con números, sin decimales (por ejemplo, 8000).');
  }
  if (steps !== null && steps > MAX_STEPS && steps !== current?.steps) {
    throw new Error('Introduce como mucho 100.000 pasos.');
  }
  return { weight, steps };
}

/** The figure typed plus a step; an empty weight starts from the last one known (null without any), empty steps from none. */
export function stepInput(
  metric: 'weight' | 'steps',
  text: string,
  step: number,
  last: number | null,
): string | null {
  const typed =
    metric === 'weight' ? parseFloat(text.replace(',', '.')) : parseInt(readSteps(text), 10);
  const from = Number.isNaN(typed) ? (metric === 'steps' ? 0 : last) : typed;
  if (from === null) return null;
  return formatNumber(Math.max(0, Math.round((from + step) * 100) / 100), 2);
}
