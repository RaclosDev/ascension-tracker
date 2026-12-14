import { addDays, format, parseISO } from 'date-fns';
import { Link } from 'react-router-dom';
import { useClientData, type CoachClient } from '../../lib/coach/api';
import type { RecentWorkout } from '../../lib/workout/types';
import type { WeekSummary } from '../../types/api';
import { formatNumber } from '../../utils/formatNumber';
import { formatBodyKg } from '../../utils/trackingHelpers';
import { QueryErrorNotice } from '../QueryErrorNotice';
import { CoachFoodSummary } from './CoachFoodSummary';
import { CoachWeekGrid } from './CoachWeekCalendar';

/** One week of what the athlete logged: workouts, steps, weight and food, day by day. */
export function RegisterWeek({
  client,
  week,
  search,
}: {
  client: CoachClient;
  week: string;
  search: string;
}) {
  const body = client.permissions.body && client.setup?.services.progress !== false;
  const training = client.permissions.training && client.setup?.services.training !== false;
  const nutrition = client.permissions.nutrition && client.setup?.services.nutrition !== false;
  const weights = useClientData<WeekSummary[]>(client.linkId, 'weights/weekly', body);
  const steps = useClientData<WeekSummary[]>(client.linkId, 'steps/weekly', body);
  const workouts = useClientData<RecentWorkout[]>(
    client.linkId,
    `workouts/recent?since=${parseISO(week).getTime()}&until=${addDays(parseISO(week), 7).getTime()}`,
    training,
  );
  const queries = [...(body ? [weights, steps] : []), ...(training ? [workouts] : [])];
  if (queries.some((query) => query.isPending))
    return (
      <p role="status" className="state-loading">
        Cargando registros…
      </p>
    );
  if (queries.some((query) => query.isError))
    return (
      <QueryErrorNotice
        retry={() => {
          queries.forEach((query) => void query.refetch());
        }}
        pending={queries.some((query) => query.isFetching)}
      />
    );
  const today = format(new Date(), 'yyyy-MM-dd');
  const dayOf = (rows: WeekSummary[] | undefined, index: number) =>
    rows?.find((row) => row.weekStart === week)?.days[index] ?? null;
  return (
    <CoachWeekGrid
      week={week}
      renderDay={(date, index) => (
        <div className="coach-register-day">
          {training && (
            <div className="coach-register-training">
              <strong>Entreno</strong>
              {(workouts.data ?? [])
                .filter((workout) => format(workout.startedAt, 'yyyy-MM-dd') === date)
                .map((workout) => (
                  <Link
                    key={workout.id}
                    to={`/entrenador/atletas/${client.linkId}/entrenos/${workout.id}${search}`}
                  >
                    {workout.name || 'Entrenamiento'}
                  </Link>
                ))}
              {!(workouts.data ?? []).some(
                (workout) => format(workout.startedAt, 'yyyy-MM-dd') === date,
              ) && <span>{date > today ? '—' : 'Sin registro'}</span>}
            </div>
          )}
          {body && (
            <>
              <div className="coach-register-metric">
                <strong>Pasos</strong>
                <span>
                  {dayOf(steps.data, index) == null ? '—' : formatNumber(dayOf(steps.data, index)!)}
                </span>
              </div>
              <div className="coach-register-metric">
                <strong>Peso</strong>
                <span>
                  {dayOf(weights.data, index) == null
                    ? '—'
                    : `${formatBodyKg(dayOf(weights.data, index)!)} kg`}
                </span>
              </div>
            </>
          )}
          {nutrition && <CoachFoodSummary linkId={client.linkId} date={date} />}
        </div>
      )}
    />
  );
}
