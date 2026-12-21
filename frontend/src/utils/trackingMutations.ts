import type { DayData } from '../types/tracking';
import { parseSafeWeight } from './weightHelper';

const MAX_STEPS = 2147483647;

/** Los pasos tal como se teclean, sin el punto (o el espacio) de los miles. */
export const readSteps = (text: string): string => {
  const value = text.trim();
  return /^\d{1,3}([. ]\d{3})+$/.test(value) ? value.replace(/[. ]/g, '') : value;
};

export function parseTrackingInputs(
  weightInput: string,
  stepsInput: string,
): Pick<DayData, 'weight' | 'steps'> {
  const weightText = weightInput.trim();
  const weight = weightText === '' ? null : parseSafeWeight(weightText);
  if (weightText !== '' && (weight === null || !/^\d+(?:[.,]\d+)?$/.test(weightText))) {
    throw new Error('Introduce un peso entre 0 y 450 kg.');
  }
  // «8.000» son ocho mil pasos.
  const stepsText = readSteps(stepsInput);
  const steps = stepsText === '' ? null : Number(stepsText);
  if (
    steps !== null &&
    (!/^\d+$/.test(stepsText) || !Number.isSafeInteger(steps) || steps > MAX_STEPS)
  ) {
    throw new Error('Escribe los pasos con números, sin decimales (por ejemplo, 8000).');
  }
  return { weight, steps };
}

interface TrackingWriter {
  post: (url: string, data: Record<string, number | string>) => Promise<unknown>;
  delete: (url: string) => Promise<unknown>;
}

export async function applyTrackingChanges(
  writer: TrackingWriter,
  date: string,
  current: Pick<DayData, 'weight' | 'steps'>,
  next: Pick<DayData, 'weight' | 'steps'>,
  onApplied: (metric: 'weight' | 'steps', value: number | null) => void,
): Promise<void> {
  for (const metric of ['weight', 'steps'] as const) {
    if (current[metric] === next[metric]) continue;
    const endpoint = metric === 'weight' ? '/weights' : '/steps';
    if (next[metric] === null) await writer.delete(`${endpoint}/${date}`);
    else await writer.post(endpoint, { date, [metric]: next[metric] });
    // Each endpoint commits independently; preserve completed work if the next one fails.
    onApplied(metric, next[metric]);
  }
}
