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

export const WEIGHT_RANGE = `Introduce un peso entre ${MIN_WEIGHT_KG} y ${MAX_WEIGHT_KG} kg.`;
