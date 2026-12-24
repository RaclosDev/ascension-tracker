import { formatNumber } from './formatNumber';
import { calcStepsFromKcal, calcStepsKcal, KCAL_PER_KG_FAT } from './nutritionCalculators';

/** Nobody is told to eat less than this, whatever the deadline asks for. */
export const LEAST_KCAL = { F: 1200, M: 1500 };
/** Nor to walk more than this, about three hours a day. */
export const MOST_STEPS = 20_000;
/** Fewer than these are no goal: any day has them, and the server takes none under it. */
export const LEAST_STEP_GOAL = 1000;
/** A share of the weight per week: from here on, what goes is muscle too. */
const QUICK_PCT = 1;
const HARSH_PCT = 1.5;
/** Under this body mass index a goal is below what is healthy for the height. */
const LEAST_BMI = 18.5;
const LONGEST_WEEKS = 104;

export interface PlanNotice {
  level: 'warning' | 'danger';
  msg: string;
  /** The deadline that solves it, to take it with one touch. */
  weeks?: number;
}

export interface LossPlan {
  totalKgToLose: number;
  dailyDeficitNeeded: number;
  weeklyRate: number;
  /** The share of the deficit that is walked, kept where neither limit is passed. */
  stepsPct: number;
  stepsKcal: number;
  stepsNeeded: number;
  dietDeficit: number;
  dailyIntake: number;
  warnings: PlanNotice[];
}

/** The lowest healthy weight for a height, to one decimal and rounded up. */
export const leastHealthyKg = (heightCm: number) =>
  Math.ceil(LEAST_BMI * (heightCm / 100) ** 2 * 10) / 10;

/** The plan to lose weight, or what has to change for there to be one: never figures nobody should follow. */
export function lossPlan({
  weightKg,
  goalKg,
  weeks,
  tdee,
  bmr,
  sex,
  heightCm,
  stepsPct,
  steps,
  coached,
}: {
  weightKg: number;
  goalKg: number;
  weeks: number;
  tdee: number;
  bmr: number;
  sex: 'M' | 'F';
  heightCm: number;
  stepsPct: number;
  /** The daily steps asked for, instead of a share: they stay when the deadline changes. */
  steps?: number | null;
  /** What is eaten is the coach's figure: only the goal and the pace are looked at. */
  coached: boolean;
}): { plan: LossPlan } | { blocked: PlanNotice } {
  const healthy = leastHealthyKg(heightCm);
  if (goalKg < healthy)
    return {
      blocked: {
        level: 'danger',
        msg: `${formatNumber(goalKg, 1)} kg está por debajo de lo saludable para tu altura. Pon una meta de ${formatNumber(healthy, 1)} kg o más.`,
      },
    };

  const totalKgToLose = weightKg - goalKg;
  const totalKcal = totalKgToLose * KCAL_PER_KG_FAT;
  const dailyDeficitNeeded = totalKcal / (weeks * 7);
  const weeklyRate = totalKgToLose / weeks;
  const calmWeeks = Math.ceil(totalKgToLose / ((weightKg * QUICK_PCT) / 100));

  // Whoever spends less than the least still loses by walking, eating what they spend.
  const least = Math.min(LEAST_KCAL[sex], Math.floor(tdee));
  const mostDiet = tdee - least;
  const mostWalked = calcStepsKcal(weightKg, MOST_STEPS);
  if (!coached && dailyDeficitNeeded > mostDiet + mostWalked) {
    const needed = Math.max(calmWeeks, Math.ceil(totalKcal / (7 * (mostDiet + mostWalked))));
    const fits = needed <= LONGEST_WEEKS;
    return {
      blocked: {
        level: 'danger',
        msg: `Ese plazo pide comer menos de ${formatNumber(least)} kcal o andar más de ${formatNumber(MOST_STEPS)} pasos al día. ${fits ? `Necesitas al menos ${needed} semanas.` : 'Pon una meta más cercana.'}`,
        weeks: fits ? needed : undefined,
      },
    };
  }

  const asked =
    steps == null
      ? stepsPct / 100
      : Math.min(1, calcStepsKcal(weightKg, steps) / dailyDeficitNeeded);
  const share = coached
    ? asked
    : Math.min(mostWalked / dailyDeficitNeeded, Math.max(asked, 1 - mostDiet / dailyDeficitNeeded));
  const stepsKcal = dailyDeficitNeeded * share;
  const dietDeficit = dailyDeficitNeeded - stepsKcal;
  const dailyIntake = tdee - dietDeficit;
  const stepsNeeded = Math.round(calcStepsFromKcal(weightKg, stepsKcal));

  const warnings: PlanNotice[] = [];
  const ratePct = (weeklyRate / weightKg) * 100;
  // A deadline a hair over it is not worth a word: the suggested one, once rounded, would be.
  if (ratePct > QUICK_PCT + 0.01) {
    const harsh = ratePct > HARSH_PCT;
    warnings.push({
      level: harsh ? 'danger' : 'warning',
      msg: `Pierdes un ${formatNumber(ratePct, 1)} % de tu peso por semana: ${harsh ? 'te costará músculo' : 'es rápido'}. Mejor en ${calmWeeks} semanas.`,
      weeks: calmWeeks,
    });
  }
  if (!coached && Math.round(dailyIntake) < Math.round(bmr)) {
    const fed = Math.max(calmWeeks, Math.ceil((totalKcal * (1 - share)) / (7 * (tdee - bmr))));
    const fits = fed <= LONGEST_WEEKS;
    warnings.push({
      level: 'danger',
      msg: `Es menos de lo que gastas en reposo (${formatNumber(bmr)} kcal). ${fits ? `Mejor en ${fed} semanas.` : 'Pon una meta más cercana.'}`,
      weeks: fits ? fed : undefined,
    });
  }
  if (!coached && stepsNeeded > 15_000)
    warnings.push({
      level: 'warning',
      msg: 'Son muchos pasos al día. Pasa parte a la dieta o alarga el plazo.',
    });
  // The most serious one: three at once were a wall nobody read.
  warnings.sort((a, b) => Number(b.level === 'danger') - Number(a.level === 'danger'));

  return {
    plan: {
      totalKgToLose,
      dailyDeficitNeeded,
      weeklyRate,
      stepsPct: share * 100,
      stepsKcal,
      stepsNeeded,
      dietDeficit,
      dailyIntake,
      warnings: warnings.slice(0, 1),
    },
  };
}
