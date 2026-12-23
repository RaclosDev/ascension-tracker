import { addDaysToDateString } from './dateHelper';
import { formatNumber } from './formatNumber';

/** Body weights a scale can give: outside them it is a slip of the finger. */
export const MIN_WEIGHT_KG = 30;
export const MAX_WEIGHT_KG = 350;

export const parseSafeWeight = (val: string | number | null | undefined): number | null => {
  if (val === null || val === undefined || val === '') return null;
  const str = String(val).replace(',', '.').trim();
  if (!/^\d+(?:\.\d+)?$/.test(str)) return null;
  const parsed = Number(str);
  if (!Number.isFinite(parsed) || parsed < MIN_WEIGHT_KG || parsed > MAX_WEIGHT_KG) {
    return null;
  }
  return Math.round(parsed * 100) / 100;
};

/** The last weigh-in of the two weeks before `date`, when `value` is more than 10 % away from it. */
export function farFromLast(
  value: number,
  date: string,
  known: readonly { date: string; weight: number }[],
): number | null {
  const since = addDaysToDateString(date, -14);
  const last = known
    .filter((entry) => entry.date < date && entry.date >= since)
    .reduce<{ date: string; weight: number } | null>(
      (latest, entry) => (!latest || entry.date > latest.date ? entry : latest),
      null,
    );
  return last && Math.abs(value - last.weight) > last.weight * 0.1 ? last.weight : null;
}

/** Asked beside the figure; a second tap on «Guardar igual» keeps it. */
export const askWeight = (value: number, last: number) =>
  `¿${formatNumber(value, 2)} kg? El último fue ${formatNumber(last, 2)}.`;

export const WEIGHT_RANGE = `Introduce un peso entre ${MIN_WEIGHT_KG} y ${MAX_WEIGHT_KG} kg.`;
