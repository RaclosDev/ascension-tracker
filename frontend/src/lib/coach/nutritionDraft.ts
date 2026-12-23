import type {
  DayGrams,
  DayType,
  NutritionPlan,
  NutritionPlanRequest,
  PlannedFood,
  PlannedMeal,
} from './nutritionPlan';
import { dayKcal } from './nutritionPlan';
import { formatNumber } from '../../utils/formatNumber';
import type { CoachRecipe } from './coachRecipes';

export function mealNutrition(recipe: DayGrams, servings: number) {
  const roundedServings = Math.round(servings * 100) / 100;
  const grams = (value: number) => Math.round(value * roundedServings * 10) / 10;
  const protein = grams(recipe.protein);
  const carbs = grams(recipe.carbs);
  const fat = grams(recipe.fat);
  return { protein, carbs, fat, kcal: Math.round(dayKcal({ protein, carbs, fat })) };
}

export const NUTRITION_DAYS = [
  { key: 'training', type: 'TRAINING', label: 'Día de entreno' },
  { key: 'rest', type: 'REST', label: 'Día de descanso' },
] as const;
export const NUTRITION_MACROS = [
  { key: 'protein', label: 'Proteína' },
  { key: 'carbs', label: 'Hidratos' },
  { key: 'fat', label: 'Grasa' },
] as const;
export const MAX_MEALS = 20;

export interface MealDraft {
  id: string;
  dayType: DayType;
  slotName: string;
  recipeId: string | null;
  deletedName: string | null;
  servings: string;
  /** A loose food instead of a recipe, with its macros per 100 g. */
  food?: PlannedFood | null;
  grams?: string;
  /** «O bien»: another option for the meal before it. */
  alternative?: boolean;
  /** «Y»: one more dish of the meal before it (salmon, and rice, and fruit). */
  part?: boolean;
}

export interface NutritionDraft {
  training: Record<keyof DayGrams, string>;
  rest: Record<keyof DayGrams, string>;
  notes: string;
  meals: MealDraft[];
}

export const nutritionDraft = (
  plan: Pick<NutritionPlan, 'training' | 'rest' | 'notes' | 'meals'> | null,
  /** With no plan yet, the kcal agreed at sign-up as a 30/40/30 split to start from. */
  kcalGoal?: number | null,
): NutritionDraft => {
  const split = (share: number, perGram: number) =>
    kcalGoal ? String(Math.round((kcalGoal * share) / perGram)) : '';
  const grams = (day: 'training' | 'rest') => ({
    protein: plan ? String(plan[day].protein) : split(0.3, 4),
    carbs: plan ? String(plan[day].carbs) : split(0.4, 4),
    fat: plan ? String(plan[day].fat) : split(0.3, 9),
  });
  return {
    training: grams('training'),
    rest: grams('rest'),
    notes: plan?.notes ?? '',
    meals: (plan?.meals ?? []).map((meal, index, all) => {
      // Dishes of one meal come one after another under the same name: the later ones are parts.
      const previous = all
        .slice(0, index)
        .filter((m) => m.dayType === meal.dayType)
        .at(-1);
      // A food comes back with the macros of its grams; the editor works per 100 g.
      const per100 = (value: number) =>
        meal.grams ? Math.round((value / meal.grams) * 1000) / 10 : value;
      return {
        id: String(index),
        dayType: meal.dayType,
        slotName: meal.slotName,
        recipeId: meal.grams ? null : meal.recipeId,
        deletedName: meal.recipeId || meal.grams ? null : meal.name,
        // Written as the coach reads it: «1,5», not «1.5».
        servings: String(meal.servings).replace('.', ','),
        food: meal.grams
          ? {
              name: meal.name,
              protein: per100(meal.protein),
              carbs: per100(meal.carbs),
              fat: per100(meal.fat),
            }
          : null,
        grams: meal.grams ? String(meal.grams) : '',
        alternative: !!meal.alternative,
        part: !meal.alternative && previous?.slotName === meal.slotName,
      };
    }),
  };
};

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
const text = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.length <= max;
const nullableText = (value: unknown, max: number) => value === null || text(value, max);
const day = (value: unknown) =>
  record(value) && NUTRITION_MACROS.every(({ key }) => text(value[key], 12));

export const isNutritionDraft = (value: unknown): value is NutritionDraft =>
  record(value) &&
  day(value.training) &&
  day(value.rest) &&
  text(value.notes, 1000) &&
  Array.isArray(value.meals) &&
  value.meals.length <= MAX_MEALS &&
  value.meals.every(
    (meal: unknown) =>
      record(meal) &&
      text(meal.id, 50) &&
      (meal.dayType === 'TRAINING' || meal.dayType === 'REST') &&
      text(meal.slotName, 60) &&
      nullableText(meal.recipeId, 100) &&
      nullableText(meal.deletedName, 120) &&
      text(meal.servings, 12),
  );

export const parseGrams = (value: string | undefined) => {
  const n = Number((value ?? '').replace(',', '.'));
  return (value ?? '').trim() !== '' && Number.isInteger(n) && n >= 1 && n <= 1000 ? n : null;
};

/** What one meal adds to the day: a recipe by its servings, a food by its grams. */
export function mealDraftNutrition(meal: MealDraft, recipes: CoachRecipe[]) {
  if (meal.food) {
    const grams = parseGrams(meal.grams);
    return grams == null ? null : mealNutrition(meal.food, grams / 100);
  }
  const recipe = recipes.find((r) => r.id === meal.recipeId);
  const servings = parseServings(meal.servings);
  return recipe && servings != null ? mealNutrition(recipe, servings) : null;
}

export const parseServings = (value: string) => {
  const n = Number(value.replace(',', '.'));
  return value.trim() !== '' && Number.isFinite(n) && n >= 0.25 && n <= 10 ? n : null;
};

/** A macro of a day's target: whole grams, a kilo at most. */
export const macroFits = (value: string) => {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n <= 1000;
};

export const parseDay = (value: Record<keyof DayGrams, string>): DayGrams | null => {
  const values = NUTRITION_MACROS.map(({ key }) => Number(value[key]));
  if (
    NUTRITION_MACROS.some(({ key }) => value[key].trim() === '') ||
    NUTRITION_MACROS.some(({ key }) => !macroFits(value[key])) ||
    values.every((n) => n === 0)
  )
    return null;
  return { protein: values[0], carbs: values[1], fat: values[2] };
};

/** Names a meal gets by its place in the day, so the coach only types one when it is different. */
const MEAL_NAMES = ['Desayuno', 'Comida', 'Cena', 'Merienda', 'Media mañana', 'Recena'];
export const defaultMealName = (index: number) => MEAL_NAMES[index] ?? `Comida ${index + 1}`;
/** The first usual name the day does not have yet: adding a meal never renames the others. */
export const nextMealName = (taken: string[]) =>
  MEAL_NAMES.find((name) => !taken.includes(name)) ?? `Comida ${taken.length + 1}`;
/** The meal a dish belongs to: a part or an alternative goes under the name of the meal it follows. */
export function headOf(meals: MealDraft[], meal: MealDraft): MealDraft {
  const own = meals.filter((m) => m.dayType === meal.dayType);
  let at = own.indexOf(meal);
  while (at > 0 && (own[at].part || own[at].alternative)) at--;
  return own[at] ?? meal;
}

const mealName = (draft: NutritionDraft, meal: NutritionDraft['meals'][number]) => {
  const head = headOf(draft.meals, meal);
  const heads = draft.meals.filter((m) => m.dayType === meal.dayType && !m.part && !m.alternative);
  return head.slotName.trim() || defaultMealName(heads.indexOf(head));
};

/** Why the plan cannot be published yet, in the words of the field to fix; null when it can. */
export function nutritionProblem(draft: NutritionDraft): string | null {
  for (const [day, label] of [
    [draft.training, 'el día de entreno'],
    [draft.rest, 'el día de descanso'],
  ] as const) {
    const empty = NUTRITION_MACROS.find(({ key }) => day[key].trim() === '');
    if (empty)
      return `${empty.key === 'carbs' ? 'Faltan' : 'Falta'} ${MACRO_NAMES[empty.key]} en ${label}.`;
    if (!parseDay(day))
      return `Revisa los gramos ${label.replace(/^el /, 'del ')}: números enteros entre 0 y 1.000.`;
  }
  for (const meal of draft.meals) {
    const day = meal.dayType === 'TRAINING' ? 'entreno' : 'descanso';
    if (meal.food) {
      if (!meal.food.name.trim())
        return `Ponle nombre al alimento de «${mealName(draft, meal)}» (día de ${day}).`;
      if (parseGrams(meal.grams) === null)
        return `Los gramos de «${meal.food.name}» van de 1 a 1000.`;
      continue;
    }
    if (!meal.recipeId)
      return meal.alternative
        ? `Elige la receta o el alimento de la alternativa de «${mealName(draft, meal)}» (día de ${day}), o quítala.`
        : `Elige la receta de «${mealName(draft, meal)}» (día de ${day}).`;
    if (parseServings(meal.servings) === null)
      return `Las raciones de «${mealName(draft, meal)}» van de 0,25 a 10.`;
  }
  return null;
}

export function nutritionRequest(draft: NutritionDraft): NutritionPlanRequest | null {
  const training = parseDay(draft.training);
  const rest = parseDay(draft.rest);
  if (!training || !rest) return null;
  const meals = [];
  for (const meal of draft.meals) {
    const alternative = meal.alternative ? { alternative: true } : {};
    if (meal.food) {
      const grams = parseGrams(meal.grams);
      if (grams === null) return null;
      meals.push({
        dayType: meal.dayType,
        slotName: mealName(draft, meal),
        food: { ...meal.food, name: meal.food.name.trim() },
        grams,
        ...alternative,
      });
      continue;
    }
    const servings = parseServings(meal.servings);
    if (!meal.recipeId || servings === null) return null;
    meals.push({
      dayType: meal.dayType,
      slotName: mealName(draft, meal),
      recipeId: meal.recipeId,
      servings: Math.round(servings * 100) / 100,
      ...alternative,
    });
  }
  return { training, rest, notes: draft.notes.trim() || null, meals };
}

export function previewNutrition(request: NutritionPlanRequest, recipes: CoachRecipe[]) {
  return {
    training: { ...request.training, kcal: dayKcal(request.training) },
    rest: { ...request.rest, kcal: dayKcal(request.rest) },
    notes: request.notes,
    meals: (request.meals ?? []).flatMap((meal): PlannedMeal[] => {
      const base = {
        dayType: meal.dayType,
        slotName: meal.slotName,
        alternative: meal.alternative ?? false,
      };
      if (meal.food && meal.grams)
        return [
          {
            ...base,
            recipeId: null,
            servings: meal.grams / 100,
            grams: meal.grams,
            name: meal.food.name,
            description: null,
            ...mealNutrition(meal.food, meal.grams / 100),
          },
        ];
      const recipe = recipes.find((item) => item.id === meal.recipeId);
      return recipe
        ? [
            {
              ...base,
              recipeId: recipe.id,
              servings: meal.servings ?? 1,
              name: recipe.name,
              description: recipe.description,
              ...mealNutrition(recipe, meal.servings ?? 1),
            },
          ]
        : [];
    }),
  };
}

/**
 * Whether the dishes of each day add up to its kcal (alternatives aside), as a sentence for the
 * publish dialog: empty when they do, within 10 %.
 */
export function squareNote(draft: NutritionDraft, recipes: CoachRecipe[]): string {
  const parts = (['TRAINING', 'REST'] as const).flatMap((type) => {
    const day = parseDay(type === 'TRAINING' ? draft.training : draft.rest);
    const meals = draft.meals.filter((meal) => meal.dayType === type);
    if (!day || meals.every((meal) => meal.alternative)) return [];
    const check = dayCheck(meals, day, recipes);
    const label = type === 'TRAINING' ? 'entreno' : 'descanso';
    const diff = Math.round(check.sum.kcal - check.goal);
    const kcal = check.off
      ? [`${diff > 0 ? 'sobran' : 'faltan'} ${formatNumber(Math.abs(diff))} kcal`]
      : [];
    const said = [...kcal, ...macroGaps(check)];
    return said.length ? [`${label}: ${said.join(', ')}`] : [];
  });
  return parts.length ? ` Ojo, los platos no cuadran (${parts.join('; ')}).` : '';
}

const MACROS = ['protein', 'carbs', 'fat'] as const;
const MACRO_NAMES = { protein: 'la proteína', carbs: 'los hidratos', fat: 'la grasa' };

/**
 * What a day's dishes add up to against its target (alternatives aside): kcal more than 10 % off,
 * a macro well past its grams, and one well short of it once the kcal come close.
 */
export function dayCheck(meals: MealDraft[], day: DayGrams, recipes: CoachRecipe[]) {
  const sum = meals.reduce(
    (total, meal) => {
      // An alternative («o bien») replaces the meal before it: it never adds to the day.
      const n = meal.alternative ? null : mealDraftNutrition(meal, recipes);
      if (!n) return total;
      return {
        kcal: total.kcal + n.kcal,
        protein: total.protein + n.protein,
        carbs: total.carbs + n.carbs,
        fat: total.fat + n.fat,
      };
    },
    { kcal: 0, protein: 0, carbs: 0, fat: 0 },
  );
  const goal = dayKcal(day);
  const off = goal > 0 && Math.abs(sum.kcal - goal) / goal > 0.1;
  const over = MACROS.filter((key) => day[key] > 0 && sum[key] > day[key] * 1.1);
  const short = off ? [] : MACROS.filter((key) => day[key] > 0 && sum[key] < day[key] * 0.9);
  return { sum, goal, off, over, short };
}

/** «se pasan los hidratos», «falta la proteína»: the verb agrees with what it names. */
export function macroGaps({ over, short }: { over: readonly string[]; short: readonly string[] }) {
  const phrase = (verb: string, keys: readonly string[]) => {
    const plural = keys.length > 1 || keys[0] === 'carbs';
    const names = keys.map((key) => MACRO_NAMES[key as keyof typeof MACRO_NAMES]).join(' y ');
    return `${verb}${plural ? 'n' : ''} ${names}`;
  };
  return [
    ...(over.length ? [phrase('se pasa', over)] : []),
    ...(short.length ? [phrase('falta', short)] : []),
  ];
}
