import { BMR_LIMITS } from './nutritionCalculators';
import { MAX_WEIGHT_KG, MIN_WEIGHT_KG } from './weightHelper';

interface AboutYou {
  sex?: 'M' | 'F' | '';
  age: string;
  heightCm: string;
  startWeight?: string | number;
  goalWeight?: string | number;
}
type NumberField = 'age' | 'heightCm' | 'startWeight' | 'goalWeight';
type AboutField = NumberField | 'sex';

/** «1,78» is a height in metres: nobody measures 1,78 cm. */
export function heightInCm(height: string): string {
  const value = Number(height.replace(',', '.'));
  return value >= 1 && value < 2.6 ? String(Math.round(value * 100)) : height;
}

/**
 * What is missing or out of its limits on «Sobre ti», by field. With a calorie plan ahead the limits
 * are the ones its sums take: outside them the plan had nothing to show and no way on.
 */
export function aboutYouErrors(form: AboutYou, withPlan: boolean) {
  const limits: Record<NumberField, readonly [number, number, string]> = {
    age: [...(withPlan ? BMR_LIMITS.age : ([10, 120] as const)), ' años'],
    heightCm: [...(withPlan ? BMR_LIMITS.heightCm : ([50, 300] as const)), ' cm'],
    startWeight: [MIN_WEIGHT_KG, withPlan ? BMR_LIMITS.weightKg[1] : MAX_WEIGHT_KG, ' kg'],
    goalWeight: [MIN_WEIGHT_KG, MAX_WEIGHT_KG, ' kg'],
  };
  const wrong: Partial<Record<AboutField, string>> = {};
  if (form.sex === '') wrong.sex = 'Elige una opción';
  for (const field of Object.keys(limits) as NumberField[]) {
    const [min, max, unit] = limits[field];
    const text = String(form[field] ?? '').replace(',', '.');
    if (text.trim() === '') wrong[field] = 'Falta la cifra';
    else if (!(Number(text) >= min && Number(text) <= max))
      wrong[field] = `Entre ${min} y ${max}${unit}`;
  }
  return wrong;
}
