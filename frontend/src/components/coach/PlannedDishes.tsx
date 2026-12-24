import { logFoods } from '@/lib/nutrition/logFood';
import { Fragment, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Plus } from 'lucide-react';
import { foodSaved } from '@/lib/nutrition/invalidateDiary';
import { useMyNutritionPlan, type DayType, type PlannedMeal } from '@/lib/coach/nutritionPlan';
import type { FoodLog, Meal } from '@/types/api';
import { formatNumber } from '../../utils/formatNumber';
import { targetMeal } from '@/lib/nutrition/mealMoments';
import { MacroLine } from '../nutrition/MacroLine';
import { belongsToMeal } from '@/utils/mealGroups';

/** 100 "g" per serving: editing the quantity in the diary then scales the macros. */
const GRAMS_PER_SERVING = 100;

/** The diary line a planned meal becomes: how it is recognised as logged later on. */
// The planned meal it came from leads the line («Merienda: Almendras»): «Merienda» and «Media
// mañana» may both land in the diary's «Snacks», and the coach still tells which one was eaten.
const productOf = (meal: PlannedMeal) =>
  `${meal.slotName}: ${meal.grams != null ? meal.name : `${meal.name} · ${amountLabel(meal)}`}`;
/** How a planned meal was logged before: still recognised as done. */
const legacyProducts = (meal: PlannedMeal) => [meal.name, `${meal.name} · ${amountLabel(meal)}`];

/** A loose food goes by its grams; a recipe by its servings. */
const amountLabel = (meal: PlannedMeal) =>
  meal.grams != null
    ? `${formatNumber(meal.grams)} g`
    : `${formatNumber(meal.servings, 2)} ${meal.servings === 1 ? 'ración' : 'raciones'}`;

/** What the coach prescribed for one diary meal and is still to eat, each dish logged with one tap. */
export default function PlannedDishes({
  date,
  dayType,
  meals,
  mealIndex,
  logs = [],
}: {
  date: string;
  dayType?: DayType | null;
  meals: Meal[];
  /** The diary meal these dishes belong to. */
  mealIndex: number;
  /** What the diary already has that day: a planned meal logged before stays done after a reload. */
  logs?: FoodLog[];
}) {
  // The plan in force that day: a plan published today does not rewrite yesterday's.
  const plan = useMyNutritionPlan(date);
  const queryClient = useQueryClient();
  // Slots just logged, until the diary brings them: from then on the diary has the last word, so a
  // meal deleted there can be logged again.
  const [logged, setLogged] = useState<Record<string, true>>({});

  // A day without a type is one the plan did not cover yet: it keeps the athlete's own targets.
  if (!dayType) return null;
  const all = plan.data?.meals ?? [];
  const day = all.filter((meal) => meal.dayType === dayType);
  if (day.length === 0 || meals.length === 0) return null;

  /** Una comida suelta del mismo nombre cuenta solo si está en su comida: nueces en la cena no son la merienda. */
  const inDiary = (k: number) => {
    const { index, meal } = targetMeal(day[k].slotName, k, meals);
    return logs.some(
      (l) =>
        l.product === productOf(day[k]) ||
        (legacyProducts(day[k]).includes(l.product) && belongsToMeal(l, meal, index)),
    );
  };
  const arrived = day.map((_, k) => k).filter((k) => logged[`${date}:${k}`] && inDiary(k));
  if (arrived.length > 0) {
    setLogged((l) => {
      const rest = { ...l };
      for (const k of arrived) delete rest[`${date}:${k}`];
      return rest;
    });
  }
  const isDone = (k: number) => !!logged[`${date}:${k}`] || inDiary(k);

  /** One notice and one «Deshacer», however many go at once. */
  const log = (dishes: number[]) => {
    const entries = dishes.map((k) => {
      const planned = day[k];
      const { index, meal } = targetMeal(planned.slotName, k, meals);
      return {
        date,
        mealIndex: index,
        mealKey: meal?.mealKey,
        product: productOf(planned),
        quantity: planned.grams ?? Math.round(planned.servings * GRAMS_PER_SERVING),
        kcal: planned.kcal,
        protein: planned.protein,
        carbs: planned.carbs,
        fat: planned.fat,
      };
    });
    const what =
      dishes.length === 1
        ? `${day[dishes[0]].name} registrado`
        : `${dishes.length} platos registrados`;
    logFoods(
      entries,
      `${what} en ${meals[mealIndex]?.name ?? 'tu diario'}`,
      foodSaved(queryClient),
    );
    setLogged((l) => ({
      ...l,
      ...Object.fromEntries(dishes.map((k) => [`${date}:${k}`, true as const])),
    }));
  };

  // Dishes of one slot go together; an «o bien» replaces them, so eating one option closes the meal.
  const mine = day.map((_, k) => k).filter((k) => slotIndexOf(day, k, meals) === mealIndex);
  const slots = [...new Set(mine.map((k) => day[k].slotName))].flatMap((slotName) => {
    const all = mine.filter((k) => day[k].slotName === slotName);
    const options = all.filter((k) => day[k].alternative);
    if (options.some(isDone)) return [];
    const dishes = all.filter((k) => !day[k].alternative);
    const left = dishes.filter((k) => !isDone(k));
    if (left.length === 0) return [];
    // Once a dish of the first option is eaten, the other options are out.
    return [{ slotName, left, options: left.length === dishes.length ? options : [] }];
  });
  if (slots.length === 0) return null;

  return (
    <ul className="planned">
      {slots.map(({ slotName, left, options }) => (
        <Fragment key={slotName}>
          {slots.length > 1 && <li className="planned-slot">{slotName}</li>}
          {[...left, ...options].map((k) => (
            <Dish key={k} planned={day[k]} onLog={() => log([k])} />
          ))}
          {left.length > 1 && options.length === 0 && (
            <li>
              <button
                type="button"
                className="btn btn-secondary planned-all"
                aria-label={`Registrar toda la comida (${left.length})`}
                onClick={() => log(left)}
              >
                <Plus size={16} aria-hidden /> Añadir los {left.length}
              </button>
            </li>
          )}
        </Fragment>
      ))}
    </ul>
  );
}

/** The diary meal the slot at `k` lands in: the same rule that logs it. */
const slotIndexOf = (day: PlannedMeal[], k: number, meals: Meal[]) =>
  targetMeal(day[k].slotName, k, meals).index;

/** A dish: its name and kcal; the amounts and how to make it wait behind a tap. */
function Dish({ planned, onLog }: { planned: PlannedMeal; onLog: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="planned-dish">
      {planned.alternative && <span className="planned-or">o</span>}
      <button
        type="button"
        className="planned-main"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="planned-name">{planned.name}</span>
        <span className="planned-figures">
          {formatNumber(planned.kcal)} kcal · {amountLabel(planned)}
          <ChevronDown size={14} aria-hidden />
        </span>
      </button>
      <button
        type="button"
        className="btn planned-log"
        data-meal-actions
        aria-label={`Registrar ${planned.name}`}
        onClick={onLog}
      >
        <Plus size={20} aria-hidden />
      </button>
      {open && (
        <div className="planned-detail">
          {/* The kcal are on the line above already. */}
          <MacroLine
            only="macros"
            kcal={planned.kcal}
            protein={planned.protein}
            carbs={planned.carbs}
            fat={planned.fat}
          />
          {planned.description && (
            <p>
              {/* The recipe is written for one serving; the plan may ask for 1,5. */}
              {planned.servings !== 1 && planned.grams == null && <strong>Por ración: </strong>}
              {planned.description}
            </p>
          )}
        </div>
      )}
    </li>
  );
}
