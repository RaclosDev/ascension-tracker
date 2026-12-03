import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { NUTRITION_DAYS } from '@/lib/coach/nutritionDraft';
import type { NutritionPlan } from '@/lib/coach/nutritionPlan';
import { formatNumber } from '../../utils/formatNumber';

type Plan = Pick<NutritionPlan, 'training' | 'rest' | 'notes' | 'meals'>;
/** Grams and servings the Spanish way: 82,5, not 82.5. */
const dec = (value: number) => String(value).replace('.', ',');
const servings = (value: number) => `${dec(value)} ${value === 1 ? 'ración' : 'raciones'}`;

/** The whole plan written out, for the preview before publishing and for past versions. */
export function NutritionPlanSummary({ plan }: { plan: Plan }) {
  return (
    <div className="plan-summary">
      {plan.notes && (
        <div className="plan-summary-notes">
          <h3>Pautas generales</h3>
          <p>{plan.notes}</p>
        </div>
      )}
      <div className="plan-summary-days">
        {NUTRITION_DAYS.map((day) => (
          <section key={day.key} className="plan-summary-day">
            <h3>{day.label}</h3>
            <p className="plan-summary-kcal">{formatNumber(plan[day.key].kcal)} kcal</p>
            <p className="plan-summary-macros">
              P {plan[day.key].protein} g · H {plan[day.key].carbs} g · G {plan[day.key].fat} g
            </p>
            <ul>
              {plan.meals
                .filter((meal) => meal.dayType === day.type)
                .map((meal, index) => (
                  <li key={index}>
                    <p className="plan-summary-meal">
                      {meal.alternative ? 'o bien' : meal.slotName}: {meal.name}
                    </p>
                    <p>
                      {meal.grams != null ? `${dec(meal.grams)} g` : servings(meal.servings)} ·{' '}
                      {formatNumber(meal.kcal)} kcal
                    </p>
                    <p>
                      P {dec(meal.protein)} g · H {dec(meal.carbs)} g · G {dec(meal.fat)} g
                    </p>
                    {meal.description && <p className="plan-summary-text">{meal.description}</p>}
                  </li>
                ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

/** The active plan whole: the targets of each kind of day and its dishes under them; either list folds. */
export function NutritionPlanBrief({ plan }: { plan: Plan }) {
  const [folded, setFolded] = useState<string[]>([]);
  return (
    <div className="plan-brief">
      <div className="plan-brief-days">
        {NUTRITION_DAYS.map((day) => {
          const target = plan[day.key];
          const meals = plan.meals.filter((meal) => meal.dayType === day.type);
          const shown = !folded.includes(day.key);
          return (
            <section key={day.key} className="plan-brief-day">
              <h3>{day.label}</h3>
              <p className="plan-brief-kcal">
                <b>{formatNumber(target.kcal)}</b> kcal
              </p>
              <dl className="plan-brief-macros">
                <div>
                  <dt>Proteína</dt>
                  <dd>{target.protein} g</dd>
                </div>
                <div>
                  <dt>Hidratos</dt>
                  <dd>{target.carbs} g</dd>
                </div>
                <div>
                  <dt>Grasa</dt>
                  <dd>{target.fat} g</dd>
                </div>
              </dl>
              {meals.length > 0 ? (
                <button
                  type="button"
                  className="plan-brief-toggle"
                  aria-expanded={shown}
                  aria-controls={`plan-brief-${day.key}`}
                  onClick={() =>
                    setFolded(shown ? [...folded, day.key] : folded.filter((k) => k !== day.key))
                  }
                >
                  {meals.length === 1 ? '1 plato pautado' : `${meals.length} platos pautados`}
                  <ChevronDown size={16} aria-hidden />
                </button>
              ) : (
                <p className="plan-brief-none">Sin platos pautados</p>
              )}
              {shown && (
                <ul id={`plan-brief-${day.key}`} className="plan-brief-meals">
                  {meals.map((meal, index) => (
                    <li key={index}>
                      <span className="plan-brief-slot">
                        {meal.alternative ? 'o bien' : meal.slotName}
                      </span>
                      <span className="plan-brief-dish">
                        {meal.name}
                        <small>
                          {meal.grams != null ? `${dec(meal.grams)} g` : servings(meal.servings)} ·
                          P {dec(meal.protein)} · H {dec(meal.carbs)} · G {dec(meal.fat)} g
                        </small>
                        {meal.description && <small>{meal.description}</small>}
                      </span>
                      <span className="plan-brief-meal-kcal">{formatNumber(meal.kcal)} kcal</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
      {plan.notes && (
        <p className="plan-brief-notes">
          <b>Pautas generales</b> {plan.notes}
        </p>
      )}
    </div>
  );
}
