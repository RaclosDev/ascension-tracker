import { Reveal } from '@/components/ui/Reveal';
import { Fragment, useState } from 'react';
import toast from 'react-hot-toast';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Plus } from 'lucide-react';
import { invalidateDiary } from '@/lib/nutrition/invalidateDiary';
import api from '@/api/client';
import { apiErrorMessage } from '@/lib/coach/api';
import { useMyNutritionPlan, type DayType, type PlannedMeal } from '@/lib/coach/nutritionPlan';
import type { FoodLog, Meal } from '@/types/api';
import { formatNumber } from '../../utils/formatNumber';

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

const plain = (text: string) => text.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** What a coach calls each moment of the day, so «Merienda» finds «Snacks» instead of dinner. */
const MOMENTS = [
  /desayun/,
  /media manana|almuerzo|tentempie|merienda|snack|picoteo|pre.?entreno|post.?entreno/,
  /comida|mediodia/,
  /cena|noche/,
];

/** The diary meal a prescribed slot goes to: same name, else the same moment, else the same position. */
export function targetMeal(slotName: string, slotIndex: number, meals: Meal[]) {
  const slot = plain(slotName);
  let index = meals.findIndex((meal) => plain(meal.name) === slot);
  if (index < 0) {
    const moment = MOMENTS.find((pattern) => pattern.test(slot));
    if (moment) index = meals.findIndex((meal) => moment.test(plain(meal.name)));
  }
  if (index < 0) index = Math.min(slotIndex, meals.length - 1);
  return { index, meal: meals[index] };
}

/** The meals the coach prescribed for the day, each logged into the diary with one tap. */
export default function PlannedMealsCard({
  date,
  dayType,
  meals,
  logs = [],
}: {
  date: string;
  dayType?: DayType | null;
  meals: Meal[];
  /** What the diary already has that day: a planned meal logged before stays done after a reload. */
  logs?: FoodLog[];
}) {
  // The plan in force that day: a plan published today does not rewrite yesterday's.
  const plan = useMyNutritionPlan(date);
  const queryClient = useQueryClient();
  const [pending, setPending] = useState<number | null>(null);
  // Slots logged in this visit, per date, so a second tap does not log twice by accident.
  const [logged, setLogged] = useState<Record<string, true>>({});

  // A day without a type is one the plan did not cover yet: it keeps the athlete's own targets.
  if (!dayType) return null;
  const all = plan.data?.meals ?? [];
  const day = all.filter((meal) => meal.dayType === dayType);
  const notes = plan.data?.notes?.trim();
  if ((day.length === 0 && !notes) || meals.length === 0) return null;

  const log = async (planned: PlannedMeal, slotIndex: number) => {
    const { index, meal } = targetMeal(planned.slotName, slotIndex, meals);
    setPending(slotIndex);
    try {
      await api.post('/nutrition/logs', {
        date,
        mealIndex: index,
        mealKey: meal?.mealKey,
        product: productOf(planned),
        quantity: planned.grams ?? Math.round(planned.servings * GRAMS_PER_SERVING),
        kcal: planned.kcal,
        protein: planned.protein,
        carbs: planned.carbs,
        fat: planned.fat,
      });
      setLogged((l) => ({ ...l, [`${date}:${slotIndex}`]: true }));
      toast.success(`${planned.name} registrado en ${meal?.name ?? 'tu diario'}`, {
        // Below, so it does not cover the next planned meal the athlete is about to log.
        position: 'bottom-center',
      });
      void invalidateDiary(queryClient);
    } catch (e) {
      toast.error(apiErrorMessage(e, 'No se pudo registrar la comida'));
    } finally {
      setPending(null);
    }
  };

  return (
    <section className="card planned-card mb-4" aria-label="Tu pauta">
      {/* One title for the whole plan; the coach's words read as its lead paragraph. */}
      <h2 className="card-title mb-1">{day.length > 0 ? 'Tu pauta de hoy' : 'Tu pauta'}</h2>
      {notes && <p className="planned-notes text-sm whitespace-pre-line">{notes}</p>}
      <ul className="flex flex-col gap-2">
        {day.map((planned, slotIndex) => {
          const isDone = (k: number) =>
            !!logged[`${date}:${k}`] ||
            logs.some(
              (l) => l.product === productOf(day[k]) || legacyProducts(day[k]).includes(l.product),
            );
          const done = isDone(slotIndex);
          // One meal is the run of rows under its name: its dishes («y») are eaten together, and
          // each «o bien» replaces them, so logging one option locks the others.
          let first = slotIndex;
          while (first > 0 && day[first - 1].slotName === planned.slotName) first--;
          let last = slotIndex;
          while (day[last + 1]?.slotName === planned.slotName) last++;
          const run = Array.from({ length: last - first + 1 }, (_, k) => first + k);
          const choice = run.some((k) => day[k].alternative);
          const part = slotIndex > first && !planned.alternative;
          // The meal's dishes still to log, for one tap on its first dish: the oil is the one forgotten.
          const pendingDishes = run.filter((k) => !day[k].alternative && !isDone(k));
          // The dishes eaten together; several of them earn one button to log the whole meal.
          const dishes = run.filter((k) => !day[k].alternative);
          // Every meal gets the same title, whether one dish or several: one hierarchy for the day.
          const header = slotIndex === first && !planned.alternative;
          const wholeMeal =
            header &&
            dishes.length > 1 &&
            pendingDishes.length > 0 &&
            !run.some((k) => day[k].alternative && isDone(k));
          // The title's kcal: those of the option eaten, else the range of the options on offer.
          const ownKcal = dishes.reduce((total, k) => total + day[k].kcal, 0);
          const options = [
            ownKcal,
            ...run.filter((k) => day[k].alternative).map((k) => day[k].kcal),
          ];
          const eatenOption = run.find((k) => day[k].alternative && isDone(k));
          const eatenOwn = dishes.some((k) => isDone(k));
          const low = Math.min(...options);
          const high = Math.max(...options);
          const mealKcal =
            eatenOption !== undefined
              ? formatNumber(day[eatenOption].kcal)
              : eatenOwn || low === high
                ? formatNumber(ownKcal)
                : `${formatNumber(low)}–${formatNumber(high)}`;
          // The option logged instead of this one: this one then reads as a quiet note, not a button.
          const chosen = done
            ? undefined
            : run.find(
                (k) => k !== slotIndex && isDone(k) && (planned.alternative || day[k].alternative),
              );
          const chosenOther = chosen !== undefined;
          return (
            <Fragment key={`${planned.slotName}-${slotIndex}`}>
              {header && (
                <li
                  className={`planned-meal-head flex flex-wrap items-center justify-between gap-x-3 gap-y-1${slotIndex > 0 ? ' border-t pt-3 mt-1' : ''}`}
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  {/* The meal's own title: it outweighs its dishes, and a line parts it from the last. */}
                  <h3 className="text-base font-bold text-white">
                    {planned.slotName}{' '}
                    <span
                      className="text-sm font-normal"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      · {mealKcal} kcal
                    </span>
                  </h3>
                  {wholeMeal && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={pending !== null}
                      onClick={async () => {
                        for (const k of pendingDishes) await log(day[k], k);
                      }}
                    >
                      Registrar toda la comida ({pendingDishes.length})
                    </button>
                  )}
                  {choice && (
                    <span className="w-full text-sm" style={{ color: 'var(--text-secondary)' }}>
                      Elige una de las opciones
                    </span>
                  )}
                </li>
              )}
              <li
                className={`flex items-center justify-between gap-3${slotIndex === first && slotIndex > 0 && !header ? ' border-t pt-3 mt-1' : ''}`}
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div className="min-w-0 flex-1">
                  {!header && (
                    <div className="text-xs uppercase" style={{ color: 'var(--text-secondary)' }}>
                      {planned.alternative
                        ? 'o bien'
                        : part
                          ? 'y'
                          : choice
                            ? `${planned.slotName} · elige una`
                            : planned.slotName}
                    </div>
                  )}
                  <div className="planned-name font-bold text-white" data-done={done || undefined}>
                    {planned.name}
                  </div>
                  {/* Logged already: one quiet line, so the plan shows what is still to eat. */}
                  {done ? (
                    <div className="planned-done text-sm">Registrado en tu diario</div>
                  ) : (
                    <>
                      <div
                        className="planned-figures text-sm"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {/* Each figure with its unit is one piece: a line never breaks inside «10 g». */}
                        {[
                          amountLabel(planned),
                          // A meal of one dish already says its kcal in its title.
                          !(header && dishes.length === 1 && !choice) &&
                            `${formatNumber(planned.kcal)} kcal`,
                          `P ${formatNumber(planned.protein, 1)} g`,
                          `H ${formatNumber(planned.carbs, 1)} g`,
                          `G ${formatNumber(planned.fat, 1)} g`,
                        ]
                          .filter((piece): piece is string => !!piece)
                          .map((piece, k) => (
                            <span key={k}>
                              {k > 0 && ' · '}
                              <span className="whitespace-nowrap">{piece}</span>
                            </span>
                          ))}
                      </div>
                      {chosen !== undefined && (
                        <div className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
                          Elegiste: {day[chosen].name}
                        </div>
                      )}
                      {/* The recipe is its list of amounts («150 g de salmón, 200 g de boniato»): in
                      sight, not behind a tap. Only a long method folds away. */}
                      {planned.description &&
                        (planned.description.length <= 160 ? (
                          <p className="planned-recipe text-sm whitespace-pre-line">
                            {/* The recipe is written for one serving; the plan may ask for 1,5. */}
                            {planned.servings !== 1 && planned.grams == null && (
                              <strong>Cada ración: </strong>
                            )}
                            {planned.description}
                          </p>
                        ) : (
                          <Reveal show="Ver receta" hide="Ocultar receta" className="text-sm mt-1">
                            <p className="whitespace-pre-line mt-1">{planned.description}</p>
                          </Reveal>
                        ))}
                    </>
                  )}
                </div>
                {!chosenOther && (
                  <button
                    type="button"
                    className="btn btn-secondary planned-log"
                    data-meal-actions
                    data-done={done || undefined}
                    aria-label={done ? `${planned.name} registrado` : `Registrar ${planned.name}`}
                    title={done ? 'Registrado' : 'Registrar en tu diario'}
                    disabled={pending !== null || done}
                    onClick={() => log(planned, slotIndex)}
                  >
                    {done ? <Check size={18} aria-hidden /> : <Plus size={18} aria-hidden />}
                  </button>
                )}
              </li>
            </Fragment>
          );
        })}
      </ul>
    </section>
  );
}
