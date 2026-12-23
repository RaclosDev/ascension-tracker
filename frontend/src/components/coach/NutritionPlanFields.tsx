import { undoToast } from './undoToast';
import { useEffect, useRef, useState } from 'react';
import { Copy, Plus } from 'lucide-react';
import { PlanMealMenu } from './PlanMealMenu';
import type { CoachRecipe } from '@/lib/coach/coachRecipes';
import { dayKcal, type DayGrams } from '@/lib/coach/nutritionPlan';
import {
  macroFits,
  parseGrams,
  dayCheck,
  macroGaps,
  NUTRITION_DAYS,
  NUTRITION_MACROS,
  MAX_MEALS,
  defaultMealName,
  nextMealName,
  mealNutrition,
  mealDraftNutrition,
  parseDay,
  parseServings,
  type MealDraft,
  type NutritionDraft,
  headOf,
} from '@/lib/coach/nutritionDraft';
import { Select } from '@/components/ui/select';
import { formatNumber } from '../../utils/formatNumber';
import { readDecimal, showDecimal } from '../../utils/decimalText';
import { PlanFoodSearch } from './PlanFoodSearch';

/** A dish's kcal; an option («o bien») says under it, small, that it does not add to the day. */
const kcalLabel = (kcal: number, alternative?: boolean) => (
  <>
    {formatNumber(kcal)} kcal
    {alternative && <small className="plan-edit-nosum">no suma</small>}
  </>
);

export function NutritionPlanFields({
  value,
  onChange,
  recipes,
  disabled,
}: {
  value: NutritionDraft;
  onChange: (value: NutritionDraft) => void;
  recipes: CoachRecipe[];
  disabled: boolean;
}) {
  // «Deshacer» comes later: it goes over what is written by then.
  const latest = useRef({ value, onChange });
  useEffect(() => {
    latest.current = { value, onChange };
  });
  return (
    <fieldset disabled={disabled} className="min-w-0 flex flex-col gap-3">
      <div className="plan-edit-days grid gap-4 sm:grid-cols-2">
        {NUTRITION_DAYS.map((day) => {
          const parsed = parseDay(value[day.key]);
          const blank = NUTRITION_MACROS.some((macro) => !String(value[day.key][macro.key]).trim());
          return (
            <fieldset key={day.key} className="plan-edit-day min-w-0 flex flex-col gap-2">
              <legend className="font-semibold text-foreground mb-1">{day.label}</legend>
              {/* The day's kcal first: the figure a coach thinks in; the grams follow below. */}
              <KcalField
                label={`Kcal ${day.label.toLowerCase()}`}
                grams={value[day.key]}
                kcal={parsed ? dayKcal(parsed) : null}
                onChange={(grams) => onChange({ ...value, [day.key]: grams })}
              />
              {NUTRITION_MACROS.map((macro) => (
                <label
                  key={macro.key}
                  className="plan-edit-macro flex items-center justify-between gap-3 text-sm"
                >
                  <span>{macro.label} (g)</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={1000}
                    step={1}
                    className="w-24 min-h-11 rounded-lg px-3 py-2 border text-right"
                    aria-label={`${macro.label} ${day.label.toLowerCase()}`}
                    value={value[day.key][macro.key]}
                    aria-invalid={
                      (value[day.key][macro.key].trim() && !macroFits(value[day.key][macro.key])) ||
                      undefined
                    }
                    // Coming from the kcal, the grams change as this box takes the focus: select what it
                    // shows then, so typing replaces it instead of adding digits to it.
                    onFocus={(event) => {
                      const box = event.currentTarget;
                      let typed = false;
                      const type = () => (typed = true);
                      box.addEventListener('beforeinput', type, { once: true });
                      requestAnimationFrame(() => {
                        box.removeEventListener('beforeinput', type);
                        // Selecting again what was typed in between would eat its first digit.
                        if (typed) return;
                        // Two quick tabs: select() on a box already left stole the focus back.
                        if (document.activeElement === box) box.select();
                      });
                    }}
                    onChange={(event) =>
                      onChange({
                        ...value,
                        [day.key]: { ...value[day.key], [macro.key]: event.target.value },
                      })
                    }
                  />
                </label>
              ))}
              {/* The range only reads as an error once something typed breaks it. */}
              {!parsed && !blank && (
                <p className="plan-edit-odd" role="alert">
                  Gramos enteros entre 0 y 1000 en cada macro.
                </p>
              )}
              {parsed && (dayKcal(parsed) < 800 || dayKcal(parsed) > 6000) && (
                <p className="plan-edit-odd" role="status">
                  {formatNumber(dayKcal(parsed))} kcal es una cifra poco habitual: revisa los gramos
                  antes de publicar.
                </p>
              )}
              <DayMeals
                day={day}
                target={parsed}
                meals={value.meals}
                recipes={recipes}
                canEdit={!disabled}
                onTarget={(grams) => {
                  const before = value[day.key];
                  onChange({
                    ...value,
                    [day.key]: {
                      protein: String(grams.protein),
                      carbs: String(grams.carbs),
                      fat: String(grams.fat),
                    },
                  });
                  undoToast(`Objetivo del ${day.label.toLowerCase()} cambiado`, () =>
                    latest.current.onChange({ ...latest.current.value, [day.key]: before }),
                  );
                }}
                onChange={(update) => {
                  const now = latest.current;
                  now.onChange({ ...now.value, meals: update(now.value.meals) });
                }}
                onCopyTraining={
                  day.type === 'REST' && value.meals.some((meal) => meal.dayType === 'TRAINING')
                    ? () =>
                        onChange({
                          ...value,
                          rest: blank ? { ...value.training } : value.rest,
                          meals: [
                            ...value.meals,
                            ...value.meals
                              .filter((meal) => meal.dayType === 'TRAINING')
                              .map((meal) => ({
                                ...meal,
                                id: crypto.randomUUID(),
                                dayType: 'REST' as const,
                              })),
                          ],
                        })
                    : undefined
                }
              />
            </fieldset>
          );
        })}
      </div>
      <label className="flex flex-col gap-1 text-sm">
        Notas
        <textarea
          className="rounded-lg px-3 py-2 border min-w-0"
          rows={3}
          maxLength={1000}
          value={value.notes}
          onChange={(event) => onChange({ ...value, notes: event.target.value })}
        />
      </label>
    </fieldset>
  );
}

type Grams = NutritionDraft['training'];

/**
 * The day's kcal, which a coach may also type: the grams follow. With protein and fat already
 * set only the carbs move; from nothing, the day is split 30 % protein, 40 % carbs, 30 % fat.
 */
function KcalField({
  label,
  grams,
  kcal,
  onChange,
}: {
  label: string;
  grams: Grams;
  kcal: number | null;
  onChange: (grams: Grams) => void;
}) {
  const [text, setText] = useState<string | null>(null);
  // The note is about these grams: once one is edited by hand it no longer holds.
  const [moved, setMoved] = useState<{ text: string; grams: Grams } | null>(null);
  const holds = moved && NUTRITION_MACROS.every(({ key }) => moved.grams[key] === grams[key]);
  const commit = () => {
    if (text === null) return;
    // «2.100» as it is shown, or «2100» as typed: the dot groups thousands.
    const asked = Number(text.replace(/\./g, '').replace(',', '.'));
    setText(null);
    if (!Number.isFinite(asked) || asked <= 0 || asked === kcal) return;
    const set = (field: string) => (field.trim() === '' ? null : Number(field));
    const p = set(grams.protein);
    const f = set(grams.fat);
    const known = p !== null && f !== null && Number.isFinite(p) && Number.isFinite(f);
    const protein = known ? p : Math.round((asked * 0.3) / 4);
    const wanted = known ? f : Math.round((asked * 0.3) / 9);
    // Whole grams land 4 kcal apart; moving the fat up to 2 g lets the day hit the kcal typed.
    const options = [0, -1, 1, -2, 2]
      .map((shift) => Math.max(0, wanted + shift))
      .map((fat) => {
        const carbs = Math.max(0, Math.round((asked - 4 * protein - 9 * fat) / 4));
        return { fat, carbs, miss: Math.abs(4 * protein + 4 * carbs + 9 * fat - asked) };
      });
    const best = options.reduce((a, b) => (b.miss < a.miss ? b : a));
    const next = { protein: String(protein), carbs: String(best.carbs), fat: String(best.fat) };
    onChange(next);
    // Say which grams moved, so nothing changes behind the coach's back.
    setMoved({
      grams: next,
      text: !known
        ? 'Reparto 30 % proteína · 40 % hidratos · 30 % grasa'
        : best.fat !== f
          ? `Ajustados hidratos (${best.carbs} g) y grasa (${best.fat} g)`
          : `Ajustados los hidratos (${best.carbs} g)`,
    });
  };
  return (
    <label
      className="plan-edit-kcal flex items-center gap-2 text-sm"
      title="Escribe las kcal del día y se ajustan los hidratos"
    >
      <input
        type="text"
        inputMode="numeric"
        className="min-h-11 rounded-lg px-3 py-2 border text-right tabular-nums"
        aria-label={label}
        placeholder="–"
        value={text ?? (kcal === null ? '' : formatNumber(kcal))}
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          commit();
        }}
      />
      <span>kcal</span>
      {holds && (
        <small role="status" style={{ color: 'var(--text-secondary)' }}>
          {moved.text}
        </small>
      )}
    </label>
  );
}

function DayMeals({
  day,
  target,
  meals,
  recipes,
  canEdit,
  onChange,
  onTarget,
  onCopyTraining,
}: {
  day: (typeof NUTRITION_DAYS)[number];
  target: DayGrams | null;
  meals: MealDraft[];
  recipes: CoachRecipe[];
  canEdit: boolean;
  onChange: (update: (meals: MealDraft[]) => MealDraft[]) => void;
  /** Makes the dishes' total the day's target. */
  onTarget: (grams: DayGrams) => void;
  /** Starts the rest day from the training day's meals, to then change what differs. */
  onCopyTraining?: () => void;
}) {
  const own = meals.filter((meal) => meal.dayType === day.type);
  const dayLabel = day.label.toLowerCase();
  // With a long recipe book, typing a few letters beats reading the whole list.
  const [find, setFind] = useState<Record<string, string>>({});
  // The meal whose recipes are laid out under its search box: one at a time.
  const [choosing, setChoosing] = useState<string | null>(null);
  const searchable = recipes.length > 5;
  const plain = (text: string) =>
    text
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  const matches = (id: string) => {
    const query = plain(find[id] ?? '').trim();
    return recipes.filter((r) => plain(r.name).includes(query));
  };
  const recipeFacts = (r: CoachRecipe) =>
    `${formatNumber(mealNutrition(r, 1).kcal)} kcal · P ${formatNumber(r.protein)} H ${formatNumber(r.carbs)} G ${formatNumber(r.fat)}`;
  const pickRecipe = (id: string, recipeId: string) => {
    patch(id, { recipeId, deletedName: null });
    setFind((all) => ({ ...all, [id]: '' }));
  };
  const patch = (id: string, change: Partial<MealDraft>) =>
    onChange((all) => all.map((meal) => (meal.id === id ? { ...meal, ...change } : meal)));
  const input = 'rounded-lg px-3 py-2 border min-w-0 min-h-11';
  const border = { borderColor: 'var(--mac-field-edge)' };
  // What the dishes add up to, so the coach sees whether they match the day's target.
  const [foodFor, setFoodFor] = useState<string | null>(null);
  // «Y»: one more dish in this meal, after its other dishes and before its options.
  const addDish = (meal: MealDraft, i: number) => {
    const id = crypto.randomUUID();
    onChange((all) => {
      let at = all.findIndex((m) => m.id === meal.id);
      while (all[at + 1]?.part && all[at + 1].dayType === meal.dayType) at++;
      const dish: MealDraft = {
        id,
        dayType: meal.dayType,
        slotName: headOf(all, meal).slotName.trim() || defaultMealName(i),
        recipeId: null,
        deletedName: null,
        servings: '1',
        part: true,
      };
      return [...all.slice(0, at + 1), dish, ...all.slice(at + 1)];
    });
    setFoodFor(id);
  };
  // «O bien»: another option for the whole meal, after its dishes and options.
  const addOption = (meal: MealDraft, i: number) => {
    const id = crypto.randomUUID();
    onChange((all) => {
      let at = all.findIndex((m) => m.id === meal.id);
      while (
        (all[at + 1]?.alternative || all[at + 1]?.part) &&
        all[at + 1].dayType === meal.dayType
      )
        at++;
      const option: MealDraft = {
        id,
        dayType: meal.dayType,
        slotName: meal.slotName.trim() || defaultMealName(i),
        recipeId: null,
        deletedName: null,
        servings: '1',
        alternative: true,
      };
      return [...all.slice(0, at + 1), option, ...all.slice(at + 1)];
    });
    setChoosing(id);
  };
  // Without a target yet, what the dishes add up to is still there to start from.
  const check = dayCheck(own, target ?? { protein: 0, carbs: 0, fat: 0 }, recipes);
  const gaps = target ? macroGaps(check) : [];

  return (
    <div className="plan-edit-meals flex flex-col gap-2 mt-2">
      <span className="text-sm" style={{ color: 'var(--text-secondary)' }}>
        Comidas pautadas
      </span>
      {/* The day's total first, and it stays at the top while the meals scroll under it. */}
      {own.length > 0 && (target || check.sum.kcal > 0) && (
        <p className="plan-edit-sum" data-off={check.off || gaps.length > 0 || undefined}>
          <b>
            Platos: {formatNumber(check.sum.kcal)}
            {target && ` de ${formatNumber(check.goal)}`} kcal
          </b>{' '}
          · P {formatNumber(check.sum.protein)}
          {target && `/${target.protein}`} · H {formatNumber(check.sum.carbs)}
          {target && `/${target.carbs}`} · G {formatNumber(check.sum.fat)}
          {target && `/${target.fat}`} g
          {(check.off || gaps.length > 0) && (
            <span className="plan-edit-warn">
              {[
                check.off &&
                  `${check.sum.kcal > check.goal ? 'sobran' : 'faltan'}\u00a0${formatNumber(Math.abs(check.sum.kcal - check.goal))}\u00a0kcal`,
                ...gaps,
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          )}
          {canEdit && check.sum.kcal > 0 && (!target || check.off || gaps.length > 0) && (
            <button
              type="button"
              className="plan-edit-match"
              onClick={() =>
                onTarget({
                  protein: Math.round(check.sum.protein),
                  carbs: Math.round(check.sum.carbs),
                  fat: Math.round(check.sum.fat),
                })
              }
            >
              Usar esta suma
            </button>
          )}
        </p>
      )}
      {own.length === 0 && (
        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          Sin comidas
        </p>
      )}
      {own.map((meal, i) => {
        const recipe = recipes.find((r) => r.id === meal.recipeId);
        const servings = parseServings(meal.servings);
        return (
          <div
            key={meal.id}
            className="plan-edit-meal flex flex-col gap-1 rounded-lg p-2 bg-black/10"
          >
            <div className="plan-edit-meal-row flex gap-2">
              {meal.alternative || meal.part ? (
                <span className="plan-edit-or">{meal.alternative ? 'o bien' : 'y'}</span>
              ) : (
                <input
                  className={`${input} flex-1`}
                  style={border}
                  maxLength={60}
                  placeholder={defaultMealName(
                    own.filter((m) => !m.part && !m.alternative).indexOf(meal),
                  )}
                  aria-label={`Nombre de la comida ${i + 1} ${dayLabel}`}
                  value={meal.slotName}
                  onChange={(e) => patch(meal.id, { slotName: e.target.value })}
                />
              )}
              {meal.food ? (
                <span className="plan-edit-grams">
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={1000}
                    step={1}
                    className={`${input} w-20 text-right`}
                    style={border}
                    aria-label={`Gramos de la comida ${i + 1} ${dayLabel}`}
                    title="Gramos"
                    value={meal.grams ?? ''}
                    aria-invalid={(meal.grams && !parseGrams(meal.grams)) || undefined}
                    onChange={(e) => patch(meal.id, { grams: e.target.value })}
                  />
                  <span aria-hidden="true">g</span>
                </span>
              ) : (
                <span className="plan-edit-grams">
                  <input
                    type="text"
                    inputMode="decimal"
                    className={`${input} w-20 text-right`}
                    style={border}
                    aria-label={`Raciones de la comida ${i + 1} ${dayLabel}`}
                    title="Raciones"
                    value={showDecimal(meal.servings)}
                    onChange={(e) => {
                      const servings = readDecimal(e.target.value);
                      if (servings !== null) patch(meal.id, { servings });
                    }}
                  />
                  <span aria-hidden="true">rac.</span>
                </span>
              )}
              {canEdit && (
                <PlanMealMenu
                  label={`Acciones de la comida ${i + 1} ${dayLabel}`}
                  actions={[
                    ...(!meal.alternative
                      ? [
                          {
                            label: 'Añadir alimento a esta comida',
                            aria: `+ y otro alimento en la comida ${i + 1} ${dayLabel}`,
                            icon: 'add' as const,
                            disabled: meals.length >= MAX_MEALS,
                            run: () => addDish(meal, i),
                          },
                        ]
                      : []),
                    ...(!meal.alternative && !meal.part
                      ? [
                          {
                            label: 'Añadir otra opción (o bien)',
                            aria: `+ o bien (otra opción) para la comida ${i + 1} ${dayLabel}`,
                            icon: 'option' as const,
                            disabled: meals.length >= MAX_MEALS,
                            run: () => addOption(meal, i),
                          },
                          {
                            label: 'Subir',
                            aria: `Subir la comida ${i + 1} ${dayLabel}`,
                            icon: 'up' as const,
                            disabled: i === 0,
                            run: () => onChange((all) => moveMeal(all, meal, -1)),
                          },
                          {
                            label: 'Bajar',
                            aria: `Bajar la comida ${i + 1} ${dayLabel}`,
                            icon: 'down' as const,
                            run: () => onChange((all) => moveMeal(all, meal, 1)),
                          },
                        ]
                      : []),
                    {
                      label: 'Quitar',
                      aria: `Quitar la comida ${i + 1} ${dayLabel}`,
                      icon: 'remove' as const,
                      run: () => {
                        const before = meals;
                        const after = removeMeal(before, meal);
                        onChange((all) => removeMeal(all, meal));
                        undoToast(
                          `${headOf(before, meal).slotName.trim() || defaultMealName(i)}: ${meal.part || meal.alternative ? 'plato quitado' : 'quitada'}`,
                          () => onChange((all) => putMealBack(all, before, after, meal)),
                        );
                      },
                    },
                  ]}
                />
              )}
            </div>
            {meal.food ? (
              <p className="plan-edit-food">
                {canEdit ? (
                  // The name the client reads: a brand's label can be made plain («Arroz basmati, crudo»).
                  <input
                    className={`${input} plan-edit-food-name`}
                    style={border}
                    maxLength={120}
                    aria-label={`Nombre del alimento de la comida ${i + 1} ${dayLabel}`}
                    value={meal.food.name}
                    onChange={(e) =>
                      patch(meal.id, { food: { ...meal.food!, name: e.target.value } })
                    }
                  />
                ) : (
                  <strong>{meal.food.name}</strong>
                )}
                <small>
                  por 100 g: P {formatNumber(meal.food.protein)} H {formatNumber(meal.food.carbs)} G{' '}
                  {formatNumber(meal.food.fat)}
                </small>
                {canEdit && (
                  <button
                    type="button"
                    className="plan-edit-switch"
                    onClick={() => patch(meal.id, { food: null, grams: '' })}
                  >
                    Cambiar
                  </button>
                )}
              </p>
            ) : foodFor === meal.id ? (
              <PlanFoodSearch
                label={`Buscar alimento para la comida ${i + 1} ${dayLabel}`}
                onCancel={() => setFoodFor(null)}
                onPick={(food) => {
                  patch(meal.id, { food, grams: '100', recipeId: null, deletedName: null });
                  setFoodFor(null);
                }}
              />
            ) : (
              <>
                {searchable && canEdit && !recipe && (
                  <input
                    type="search"
                    className={`${input} plan-edit-find`}
                    style={border}
                    aria-label={`Buscar receta para la comida ${i + 1} ${dayLabel}`}
                    placeholder="Elige o busca una receta…"
                    autoFocus={choosing === meal.id}
                    onFocus={() => setChoosing(meal.id)}
                    value={find[meal.id] ?? ''}
                    onChange={(e) => setFind((all) => ({ ...all, [meal.id]: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key !== 'Enter') return;
                      e.preventDefault();
                      const first = matches(meal.id)[0];
                      if (first) pickRecipe(meal.id, first.id);
                    }}
                  />
                )}
                {/* The recipes themselves, narrowed as you type: one click, or Enter, picks. */}
                {searchable && canEdit && !recipe ? (
                  choosing === meal.id && (
                    <ul
                      ref={reveal}
                      className="plan-edit-results"
                      aria-label={`Recetas que coinciden, comida ${i + 1}`}
                    >
                      {matches(meal.id).length === 0 ? (
                        <li className="plan-edit-none">Ninguna receta se llama así.</li>
                      ) : (
                        matches(meal.id).map((r) => (
                          <li key={r.id}>
                            <button type="button" onClick={() => pickRecipe(meal.id, r.id)}>
                              <strong>{r.name}</strong>
                              <small>{recipeFacts(r)}</small>
                            </button>
                          </li>
                        ))
                      )}
                    </ul>
                  )
                ) : (
                  <Select
                    className={input}
                    style={border}
                    aria-label={`Receta de la comida ${i + 1} ${dayLabel}`}
                    value={meal.recipeId ?? ''}
                    onChange={(e) =>
                      patch(meal.id, { recipeId: e.target.value || null, deletedName: null })
                    }
                  >
                    <option value="">
                      {meal.deletedName
                        ? `${meal.deletedName} (receta borrada)`
                        : 'Elige una receta'}
                    </option>
                    {recipes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {/* Its kcal and macros per serving, to square the day without guessing. */}
                        {r.id === meal.recipeId ? r.name : `${r.name} · ${recipeFacts(r)}`}
                      </option>
                    ))}
                    {meal.recipeId && !recipe && (
                      <option value={meal.recipeId}>Receta no disponible</option>
                    )}
                  </Select>
                )}
              </>
            )}
            {canEdit && !meal.food && foodFor !== meal.id && !recipe && (
              <div className="plan-edit-actions">
                <button
                  type="button"
                  className="plan-edit-switch"
                  onClick={() => setFoodFor(meal.id)}
                >
                  Alimento suelto en gramos
                </button>
              </div>
            )}
            <span
              className="text-xs"
              style={{ color: 'var(--text-secondary)' }}
              data-lost={
                !meal.food && (meal.deletedName || (meal.recipeId && !recipe)) ? '' : undefined
              }
            >
              {meal.food
                ? mealDraftNutrition(meal, recipes)
                  ? kcalLabel(mealDraftNutrition(meal, recipes)!.kcal, meal.alternative)
                  : 'Gramos entre 1 y 1000'
                : meal.deletedName || (meal.recipeId && !recipe)
                  ? 'Receta no disponible: elige otra o quita la comida.'
                  : recipe && servings != null
                    ? kcalLabel(mealNutrition(recipe, servings).kcal, meal.alternative)
                    : servings == null
                      ? 'Raciones entre 0,25 y 10'
                      : ''}
            </span>
          </div>
        );
      })}
      {canEdit && (
        <button
          type="button"
          className="btn btn-secondary self-start"
          disabled={meals.length >= MAX_MEALS}
          onClick={() => {
            const id = crypto.randomUUID();
            setChoosing(id);
            onChange((all) => [
              // Meals left unnamed keep the name they show now, so the new one moves none of them.
              ...all.map((meal, i, list) =>
                meal.dayType !== day.type || meal.slotName.trim()
                  ? meal
                  : {
                      ...meal,
                      slotName: defaultMealName(
                        list.filter((m) => m.dayType === day.type).indexOf(meal),
                      ),
                    },
              ),
              {
                id,
                dayType: day.type,
                slotName: nextMealName(
                  own.map((meal, i) => meal.slotName.trim() || defaultMealName(i)),
                ),
                recipeId: null,
                deletedName: null,
                servings: '1',
              },
            ]);
          }}
        >
          <Plus size={16} aria-hidden /> Añadir comida
        </button>
      )}
      {canEdit && onCopyTraining && own.length === 0 && (
        <button
          type="button"
          className="btn btn-secondary self-start"
          disabled={meals.length * 2 > MAX_MEALS}
          onClick={onCopyTraining}
        >
          <Copy size={16} aria-hidden /> Copiar del día de entreno
        </button>
      )}
      {canEdit && recipes.length === 0 && (
        <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
          Crea recetas en tu biblioteca para pautar comidas.
        </p>
      )}
    </div>
  );
}

/** The recipes open under the box: brought into view when the bar at the foot would cover them. */
const reveal = (list: HTMLElement | null) => list?.scrollIntoView?.({ block: 'nearest' });

/** A meal with its other dishes («y») and options («o bien»), as one block of the day. */
function blocksOf(meals: MealDraft[]): MealDraft[][] {
  const blocks: MealDraft[][] = [];
  meals.forEach((meal) => {
    if ((meal.part || meal.alternative) && blocks.length) blocks[blocks.length - 1].push(meal);
    else blocks.push([meal]);
  });
  return blocks;
}

/** Moves a whole meal one place up or down within its day. */
function moveMeal(all: MealDraft[], meal: MealDraft, step: -1 | 1): MealDraft[] {
  const blocks = blocksOf(all.filter((m) => m.dayType === meal.dayType));
  const at = blocks.findIndex((block) => block[0].id === meal.id);
  const to = at + step;
  if (at < 0 || to < 0 || to >= blocks.length) return all;
  [blocks[at], blocks[to]] = [blocks[to], blocks[at]];
  return [...all.filter((m) => m.dayType !== meal.dayType), ...blocks.flat()];
}

/** Removing a meal's first dish leaves the next one as the meal, never under the meal before. */
/** Undoes `removeMeal`: the meal goes back after the one it followed, and the next to its old place. */
function putMealBack(
  now: MealDraft[],
  before: MealDraft[],
  after: MealDraft[],
  meal: MealDraft,
): MealDraft[] {
  if (now.length >= MAX_MEALS || now.some((m) => m.id === meal.id)) return now;
  const promoted = after.find((m) => !before.includes(m));
  const was = before.find((m) => m.id === promoted?.id);
  const rest = now.map((m) =>
    was && m.id === was.id ? { ...m, part: was.part, alternative: was.alternative } : m,
  );
  const earlier = before.slice(0, before.indexOf(meal)).map((m) => m.id);
  const at = rest.map((m) => earlier.includes(m.id)).lastIndexOf(true) + 1;
  return [...rest.slice(0, at), meal, ...rest.slice(at)];
}

function removeMeal(all: MealDraft[], meal: MealDraft): MealDraft[] {
  const own = all.filter((m) => m.dayType === meal.dayType);
  const next = own[own.findIndex((m) => m.id === meal.id) + 1];
  const promote = !meal.part && !meal.alternative && (next?.part || next?.alternative);
  return all
    .filter((m) => m.id !== meal.id)
    .map((m) => (promote && m.id === next!.id ? { ...m, part: false, alternative: false } : m));
}
