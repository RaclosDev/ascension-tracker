export const KCAL_PER_KG_FAT = 7700;

export const parseNumber = (val: string | number | undefined | null): number | null => {
  if (val === undefined || val === null || val === '') return null;
  if (typeof val === 'number') return isFinite(val) ? val : null;
  const str = val.replace(',', '.');
  const num = parseFloat(str);
  return isFinite(num) ? num : null;
};

/** Outside these the formula is not worth its figure. */
export const BMR_LIMITS = {
  weightKg: [30, 300],
  heightCm: [120, 230],
  age: [14, 100],
} as const;

const within = (value: number, [min, max]: readonly [number, number]) =>
  value >= min && value <= max;

export const calcBmr = (
  sex: 'M' | 'F',
  weightKg: number,
  heightCm: number,
  age: number,
): number | null => {
  if (!within(weightKg, BMR_LIMITS.weightKg)) return null;
  if (!within(heightCm, BMR_LIMITS.heightCm)) return null;
  if (!within(age, BMR_LIMITS.age)) return null;

  const base = 10 * weightKg + 6.25 * heightCm - 5 * age;
  return sex === 'M' ? base + 5 : base - 161;
};

export const calcTdee = (bmr: number, factor: number): number => {
  return bmr * factor;
};

interface NavyParams {
  sex: 'M' | 'F';
  heightCm: number;
  waistCm: number;
  neckCm: number;
  hipCm?: number;
}

export const calcBodyFatNavy = (params: NavyParams): number | null => {
  const { sex, heightCm, waistCm, neckCm, hipCm } = params;
  if (!heightCm || !waistCm || !neckCm) return null;

  if (sex === 'M') {
    if (waistCm - neckCm <= 0) return null;
    const bf =
      495 / (1.0324 - 0.19077 * Math.log10(waistCm - neckCm) + 0.15456 * Math.log10(heightCm)) -
      450;
    if (bf < 2 || bf > 60) return null;
    return bf;
  } else {
    if (!hipCm) return null;
    if (waistCm + hipCm - neckCm <= 0) return null;
    const bf =
      495 /
        (1.29579 - 0.35004 * Math.log10(waistCm + hipCm - neckCm) + 0.221 * Math.log10(heightCm)) -
      450;
    if (bf < 2 || bf > 60) return null;
    return bf;
  }
};

export const calcBodyComposition = (weightKg: number, bfPct: number) => {
  const fatKg = weightKg * (bfPct / 100);
  const leanKg = weightKg - fatKg;
  return { fatKg, leanKg };
};

/** Weyand biomechanics: energy per step impact */
export const calcStepsKcal = (weightKg: number, steps: number): number => {
  if (weightKg <= 0 || steps <= 0) return 0;
  const energyJ = 2.74 * weightKg * (steps / 2);
  return energyJ / 4184;
};

/** Reverse: how many steps to burn targetKcal */
export const calcStepsFromKcal = (weightKg: number, targetKcal: number): number => {
  if (weightKg <= 0 || targetKcal <= 0) return 0;
  return (targetKcal * 4184 * 2) / (2.74 * weightKg);
};

/**
 * The balanced split, as the server works it out (MacroCalculatorService): 2 g of protein per kilo, but
 * never more than what the fat leaves, so the macros do not add up to more than the calories.
 */
export function balancedMacros(kcal: number, weightKg: number) {
  const fat = (kcal * 0.22) / 9;
  const protein = Math.min(weightKg * 2, (kcal - fat * 9) / 4);
  const carbs = Math.max(0, (kcal - protein * 4 - fat * 9) / 4);
  return { bP: Math.round(protein), bF: Math.round(fat), bC: Math.round(carbs) };
}
