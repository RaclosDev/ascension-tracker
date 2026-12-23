type ManualFoodValues = {
  name: string;
  brand: string;
  kcal: string;
  protein: string;
  carbs: string;
  fat: string;
};

type MacroValues = Pick<ManualFoodValues, 'kcal' | 'protein' | 'carbs' | 'fat'>;

const grams = (value: string) => parseFloat(value.replace(',', '.')) || 0;

/** Las kcal que salen de los macros; en blanco si no hay ninguno. */
export function kcalFromMacros({ protein, carbs, fat }: Omit<MacroValues, 'kcal'>): string {
  if (!protein && !carbs && !fat) return '';
  return String(Math.round((grams(protein) * 4 + grams(carbs) * 4 + grams(fat) * 9) * 10) / 10);
}

/**
 * Cambia un campo. Las kcal siguen a los macros mientras sean las calculadas; las escritas (o las de
 * la etiqueta) se respetan hasta que se vacían.
 */
export function updateManualFoodForm<T extends MacroValues>(
  form: T,
  field: string,
  value: string,
): T {
  const next = { ...form, [field]: value };
  if (!['protein', 'carbs', 'fat'].includes(field)) return next;
  const own = form.kcal !== '' && form.kcal !== kcalFromMacros(form);
  return own ? next : { ...next, kcal: kcalFromMacros(next) };
}

/** En 100 g de alimento no caben más de 100 g de macros. */
export const macrosOverflow = (protein: number, carbs: number, fat: number) =>
  Math.round((protein + carbs + fat) * 10) / 10 > 100;

/** Lo que no cuadra en un alimento por 100 g, para decirlo bajo sus cifras. */
export function foodProblem(values: MacroValues): string | null {
  if (macrosOverflow(grams(values.protein), grams(values.carbs), grams(values.fat)))
    return 'Los macros no pueden sumar más de 100 g por cada 100 g';
  // 100 g de grasa pura son 900 kcal.
  if (grams(values.kcal) > 900) return 'Como mucho, 900 kcal por cada 100 g';
  return null;
}

/** El agua tiene 0 kcal y un 0 escrito vale; las cuatro casillas vacías no son un alimento. */
export const noFigures = ({ kcal, protein, carbs, fat }: MacroValues) =>
  ![kcal, protein, carbs, fat].some((value) => value.trim());

/** En el diario va «nombre (marca)» en 255 caracteres; en Mis alimentos caben 200 de cada uno. */
export const foodTextMax = (other: string) =>
  Math.min(200, 255 - (other.trim() ? other.trim().length + 3 : 0));
