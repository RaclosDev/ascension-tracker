import { Scale } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { useClientData } from '../../lib/coach/api';
import type { WeekSummary } from '../../types/api';
import type { WeeklyMetricResponse } from '../../types/tracking';
import {
  DAY_NAMES,
  formatBodyAverage,
  getMondayStr,
  mergeWeeksData,
} from '../../utils/trackingHelpers';
import { yearFormat } from '../../utils/dateHelper';
import { weightGoal } from '../../utils/weightGoal';
import { TrackingWeeklyStats } from '../tracking/TrackingWeeklyStats';
import { QueryState } from './ClientSection';
import { formatNumber } from '../../utils/formatNumber';

const PAGE = 6;
const asMetric = (weeks?: WeekSummary[]) => (weeks ?? []) as unknown as WeeklyMetricResponse[];

function Cell({ value, unit }: { value: string | null; unit: string }) {
  return (
    <div className="coach-tracking-cell">
      {value == null ? (
        <span aria-hidden="true">—</span>
      ) : (
        <>
          {value}
          <small> {unit}</small>
        </>
      )}
    </div>
  );
}

/** The athlete's own weekly tracking, read-only: a card per week with weight, steps and calories per day. */
export function CoachTracking({
  linkId,
  weights,
  steps,
  calories,
  weekHref,
  stepGoal,
  goalWeight,
}: {
  linkId: string;
  stepGoal?: number | null;
  goalWeight?: number | null;
  /** Which metrics the coach can read and has chosen to show. */
  weights: boolean;
  steps: boolean;
  calories: boolean;
  weekHref: (week: string) => string;
}) {
  const w = useClientData<WeekSummary[]>(linkId, 'weights/weekly', weights);
  const s = useClientData<WeekSummary[]>(linkId, 'steps/weekly', steps);
  const k = useClientData<WeekSummary[]>(linkId, 'nutrition/calories/weekly', calories);
  const [shown, setShown] = useState(PAGE);
  const weeks = useMemo(
    () =>
      mergeWeeksData(
        weights ? asMetric(w.data) : [],
        steps ? asMetric(s.data) : [],
        calories ? asMetric(k.data) : [],
      ).reverse(),
    [w.data, s.data, k.data, weights, steps, calories],
  );
  const toGoal = weightGoal(
    weeks.find((week) => week.averageWeight !== null)?.averageWeight ?? null,
    goalWeight ?? null,
  );
  const today = format(new Date(), 'yyyy-MM-dd');
  const currentMonday = getMondayStr();
  const loading = (weights && w.isLoading) || (steps && s.isLoading) || (calories && k.isLoading);
  const failed = (weights && w.isError) || (steps && s.isError) || (calories && k.isError);

  return (
    <div className="calendar-container coach-tracking">
      <QueryState isLoading={loading} isError={failed} />
      {weeks.slice(0, shown).map((week) => (
        <section
          key={week.weekStart}
          className="calendar-week"
          aria-label={`Semana del ${week.weekStart}`}
        >
          <div className="calendar-week-header">
            <Link className="calendar-week-title" to={weekHref(week.weekStart)}>
              {format(
                new Date(week.weekStart + 'T00:00:00'),
                `d MMM${yearFormat(week.weekStart)}`,
                {
                  locale: es,
                },
              )}
              {week.weekStart === currentMonday && (
                <span className="current-week-label"> ACTUAL</span>
              )}
            </Link>
            <TrackingWeeklyStats
              week={week}
              showWeight={weights}
              showSteps={steps}
              showCalories={calories}
              stepGoal={stepGoal}
              weightGoal={toGoal}
            />
          </div>
          <div className="calendar-grid">
            {week.days.map((day, i) => {
              const date = new Date(week.weekStart + 'T00:00:00');
              date.setDate(date.getDate() + i);
              const dateStr = format(date, 'yyyy-MM-dd');
              return (
                <div
                  key={dateStr}
                  className={`calendar-day ${dateStr === today ? 'is-today' : ''} ${dateStr > today ? 'is-future' : ''}`}
                >
                  <div className="calendar-day-name">{DAY_NAMES[i]}</div>
                  <div className="calendar-day-date">{format(date, 'd MMM', { locale: es })}</div>
                  <div className="coach-tracking-cells">
                    {weights && (
                      <Cell
                        value={day.weight == null ? null : formatBodyAverage(day.weight)}
                        unit="kg"
                      />
                    )}
                    {steps && (
                      <Cell
                        value={day.steps == null ? null : formatNumber(day.steps)}
                        unit="pasos"
                      />
                    )}
                    {calories && (
                      <Cell
                        value={day.calories == null ? null : formatNumber(day.calories)}
                        unit="kcal"
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}
      {!loading && !failed && weeks.length === 0 && (
        <div className="day-empty">
          <Scale size={28} strokeWidth={1.5} aria-hidden />
          <p>Sin registros todavía</p>
        </div>
      )}
      {weeks.length > shown && (
        <button type="button" className="btn btn-secondary" onClick={() => setShown(shown + PAGE)}>
          Ver semanas anteriores
        </button>
      )}
    </div>
  );
}
