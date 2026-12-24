import { format } from 'date-fns';
import { useState } from 'react';
import { useClientData, type CoachTargets } from '../../lib/coach/api';
import { formatNumber } from '../../utils/formatNumber';
import type { FoodLog } from '../../types/api';
import { getLocalDateString } from '../../utils/dateHelper';
import { useNutritionAdherence } from '../../lib/coach/nutritionAdherence';
import { ClientFoodDay } from './ClientFoodDay';
import { QueryErrorNotice } from '../QueryErrorNotice';
import { Skeleton } from '../ui/skeleton';
import { isUnavailable } from '@/lib/workout/api';

const LABELS = { kcal: 'kcal', protein: 'Proteína', carbs: 'Hidratos', fat: 'Grasa' };
/** What fits beside the figures when seven days share the row. */
const SHORT = { kcal: 'kcal', protein: 'P', carbs: 'H', fat: 'G' };

/** The day's food while it loads: the same summary and rows, with the figures still to come. */
export function FoodSummarySkeleton() {
  return (
    <div className="coach-food-summary" role="status" aria-label="Cargando comidas…">
      <div className="coach-food-summary-skeleton">
        <strong>Comidas</strong>
        <dl aria-hidden="true">
          {Object.values(LABELS).map((label) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                <Skeleton className="inline-block h-3.5 w-14 align-middle" />
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

export function CoachFoodSummary({ linkId, date }: { linkId: string; date: string }) {
  const [open, setOpen] = useState(false);
  const query = useNutritionAdherence(linkId, 12);
  const day = query.data?.flatMap((week) => week.days).find((day) => day.date === date);
  const older = useClientData<FoodLog[]>(
    linkId,
    `nutrition/logs?date=${date}`,
    query.isSuccess && !day && date <= getLocalDateString(),
  );
  // Without a plan, the athlete's own goal: the same one the diary measures against.
  const own = useClientData<CoachTargets>(linkId, 'targets', true).data;
  const goal = (key: keyof typeof LABELS) =>
    day?.target?.[key] ?? (key === 'kcal' ? own?.kcal : null);
  const intake =
    day?.intake ??
    (older.data?.length
      ? older.data.reduce(
          (total, log) => ({
            kcal: total.kcal + log.kcal,
            protein: total.protein + log.protein,
            carbs: total.carbs + log.carbs,
            fat: total.fat + log.fat,
          }),
          { kcal: 0, protein: 0, carbs: 0, fat: 0 },
        )
      : null);
  if (!query.isError && isUnavailable(query))
    return <QueryErrorNotice retry={() => void query.refetch()} pending />;
  if (query.isPending) return <FoodSummarySkeleton />;
  if (query.isError) return <QueryErrorNotice retry={query.refetch} pending={query.isFetching} />;
  if (older.isFetching && !day && !older.data) return <FoodSummarySkeleton />;
  if (older.isError) return <QueryErrorNotice retry={older.refetch} pending={older.isFetching} />;
  const future = date > format(new Date(), 'yyyy-MM-dd');
  const labels = LABELS;
  return (
    <details className="coach-food-summary" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>
        <strong>
          Comidas <span aria-hidden="true">{open ? '▴' : '▾'}</span>
        </strong>
        {intake ? (
          <dl>
            {(Object.keys(labels) as Array<keyof typeof labels>).map((key) => (
              <div key={key}>
                <dt>
                  <span className="coach-food-long">{labels[key]}</span>
                  <abbr className="coach-food-short" title={labels[key]}>
                    {SHORT[key]}
                  </abbr>
                </dt>
                <dd>
                  {formatNumber(Math.round(intake[key]))}
                  {!!goal(key) && `/${formatNumber(Math.round(goal(key)!))}`}
                  {key === 'kcal' ? (goal(key) ? '' : ' kcal') : ' g'}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <span>{future ? '—' : 'Sin registro'}</span>
        )}
      </summary>
      {open && <ClientFoodDay linkId={linkId} date={date} />}
    </details>
  );
}
