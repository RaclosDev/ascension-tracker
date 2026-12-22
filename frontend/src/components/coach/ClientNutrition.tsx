import { Link } from 'react-router-dom';
import { NotebookPen, Utensils } from 'lucide-react';
import { useClientData, type CoachTargets } from '../../lib/coach/api';
import { NUTRITION_DAYS } from '../../lib/coach/nutritionDraft';
import { useCoachNutritionPlan } from '../../lib/coach/nutritionPlan';
import { useAthleteLinks } from './AthleteShell';
import { NutritionDiary } from './NutritionDiary';
import { NutritionPlanSection } from './NutritionPlanSection';
import { Section, num } from './ClientSection';
import { formatNumber } from '../../utils/formatNumber';
import { who } from '@/lib/coach/who';

/** Nutrition in two views: what the athlete ate, and the plan the coach sets. */
export default function NutritionSection({
  linkId,
  view,
  canEditPlan,
}: {
  linkId: string;
  view: 'diario' | 'pauta';
  canEditPlan: boolean;
}) {
  const plan = useCoachNutritionPlan(linkId);
  const targets = useClientData<CoachTargets>(linkId, 'targets', true);
  const { sectionHref } = useAthleteLinks(linkId);
  const own = targets.data;
  const current = plan.data;
  const ownLine = plan.isSuccess && !plan.data && own && (
    <p className="athlete-nutrition-own">
      Objetivos propios de tu {who.one}:{' '}
      {[
        num(own.kcal, ' kcal'),
        // Only the macros they set: three «Sin datos» in a row say nothing.
        own.customProteinGrams != null && `P ${num(own.customProteinGrams, ' g')}`,
        own.customCarbsGrams != null && `H ${num(own.customCarbsGrams, ' g')}`,
        own.customFatGrams != null && `G ${num(own.customFatGrams, ' g')}`,
      ]
        .filter(Boolean)
        .join(' · ')}
    </p>
  );

  if (view === 'pauta')
    return (
      <div className="athlete-nutrition">
        <Section title="Pauta de nutrición" icon={<Utensils size={18} aria-hidden />}>
          <NutritionPlanSection linkId={linkId} canEdit={canEditPlan} />
          {ownLine}
        </Section>
      </div>
    );

  return (
    <div className="athlete-nutrition">
      {/* The strip holds its place while the plan loads, so the diary under it does not drop. */}
      {!plan.isError && (
        <div className="athlete-nutrition-targets" aria-busy={!plan.isSuccess || undefined}>
          {!plan.isSuccess ? null : current ? (
            <dl>
              {NUTRITION_DAYS.map((day) => (
                <div key={day.key}>
                  <dt>{day.label}</dt>
                  <dd>
                    <b>{formatNumber(current[day.key].kcal)} kcal</b> · P {current[day.key].protein}{' '}
                    g · H {current[day.key].carbs} g · G {current[day.key].fat} g
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <div>
              <p>Sin pauta publicada.</p>
              {ownLine}
            </div>
          )}
          {plan.isSuccess && (
            <Link className="btn btn-secondary" to={sectionHref('pauta')}>
              {plan.data ? 'Ver pauta' : canEditPlan ? 'Crear pauta' : 'Ver pauta'}
            </Link>
          )}
        </div>
      )}
      <Section title="Diario de comidas" icon={<NotebookPen size={18} aria-hidden />}>
        <NutritionDiary linkId={linkId} />
      </Section>
    </div>
  );
}
