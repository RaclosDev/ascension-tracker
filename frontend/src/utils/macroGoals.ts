/** The limits the server takes: a figure outside them is said beside its field, never swapped. */
const MIN_KCAL = 500;
const MAX_KCAL = 20000;
const MAX_GRAMS = 5000;
const KCAL_TEXT = 'Entre 500 y 20.000 kcal';

const GRAMS = ['customProteinGrams', 'customFatGrams', 'customCarbsGrams'] as const;
const PERCENTAGES = ['customProteinPct', 'customFatPct', 'customCarbsPct'] as const;

type Gram = (typeof GRAMS)[number];
type Percentage = (typeof PERCENTAGES)[number];
type Figures = Record<Gram | Percentage | 'kcal', string | number> & { macroStrategy: string };
export type MacroErrors = Partial<Record<Gram | Percentage | 'kcal' | 'total', string>>;

/** The figure as written, or null when there is none: an empty field is not a zero. */
const figure = (value: string | number | null | undefined) => {
  const text = String(value ?? '')
    .replace(',', '.')
    .trim();
  return text === '' || !Number.isFinite(Number(text)) ? null : Number(text);
};
const tenth = (value: string | number) => Math.round((figure(value) ?? 0) * 10) / 10;
const kcalOf = (form: Figures) =>
  Math.round(
    tenth(form.customProteinGrams) * 4 +
      tenth(form.customFatGrams) * 9 +
      tenth(form.customCarbsGrams) * 4,
  );
const kcalFits = (kcal: number) => kcal >= MIN_KCAL && kcal <= MAX_KCAL;

/** What keeps the chosen strategy from being saved, by field; `total` is the sum of the grams. */
export function macroErrors(form: Figures): MacroErrors {
  const wrong: MacroErrors = {};
  const check = (fields: readonly (Gram | Percentage)[], max: number, text: string) => {
    for (const field of fields) {
      const value = figure(form[field]);
      if (value === null) wrong[field] = 'Falta la cifra';
      else if (value < 0 || value > max) wrong[field] = text;
    }
  };
  if (form.macroStrategy === 'CUSTOM_GRAMS') {
    check(GRAMS, MAX_GRAMS, 'Hasta 5.000 g');
    if (Object.keys(wrong).length === 0 && !kcalFits(kcalOf(form))) wrong.total = KCAL_TEXT;
    return wrong;
  }
  if (form.macroStrategy === 'CUSTOM_PCT') check(PERCENTAGES, 100, 'Entre 0 y 100');
  const kcal = figure(form.kcal);
  if (kcal === null) wrong.kcal = 'Faltan las calorías';
  else if (!kcalFits(Math.round(kcal))) wrong.kcal = KCAL_TEXT;
  return wrong;
}

/** The figures of the chosen strategy only: the other ones stay in the server as they were. */
export function macroGoals(form: Figures) {
  const { macroStrategy } = form;
  if (macroStrategy === 'CUSTOM_GRAMS')
    return {
      macroStrategy,
      kcal: kcalOf(form),
      customProteinGrams: tenth(form.customProteinGrams),
      customFatGrams: tenth(form.customFatGrams),
      customCarbsGrams: tenth(form.customCarbsGrams),
    };
  const kcal = Math.round(figure(form.kcal) ?? 0);
  if (macroStrategy !== 'CUSTOM_PCT') return { macroStrategy, kcal };
  return {
    macroStrategy,
    kcal,
    customProteinPct: tenth(form.customProteinPct),
    customFatPct: tenth(form.customFatPct),
    customCarbsPct: tenth(form.customCarbsPct),
  };
}
