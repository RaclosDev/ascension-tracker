import { addDays, format, parseISO } from 'date-fns';
import { Link } from 'react-router-dom';
import { useClientData, type CoachClient } from '../../lib/coach/api';
import type { RecentWorkout } from '../../lib/workout/types';
import type { WeekSummary } from '../../types/api';
import { formatNumber } from '../../utils/formatNumber';
import { formatBodyAverage } from '../../utils/trackingHelpers';
import { QueryErrorNotice } from '../QueryErrorNotice';
import { CoachFoodSummary, FoodSummarySkeleton } from './CoachFoodSummary';
import { Skeleton } from '../ui/skeleton';
import { CoachWeekGrid } from './CoachWeekCalendar';
import { isUnavailable } from '@/lib/workout/api';

/** One week of what the athlete logged: workouts, steps, weight and food, day by day. */
export function RegisterWeek({
  client,
  week,
  search,
  since = week,
  until,
}: {
  client: CoachClient;
  week: string;
  search: string;
  /** First day of the sessions read; the page passes its earliest week so every week shares one request. */
  since?: string;
  /** Day after the last one read (a week after `week` if left out); shared by every week like `since`. */
  until?: string;
}) {
  const body = client.permissions.body && client.setup?.services.progress !== false;
  const training = client.permissions.training && client.setup?.services.training !== false;
  const nutrition = client.permissions.nutrition && client.setup?.services.nutrition !== false;
  const weights = useClientData<WeekSummary[]>(client.linkId, 'weights/weekly', body);
  const steps = useClientData<WeekSummary[]>(client.linkId, 'steps/weekly', body);
  const workouts = useClientData<RecentWorkout[]>(
    client.linkId,
    `workouts/recent?since=${parseISO(since).getTime()}&until=${(until ? parseISO(until) : addDays(parseISO(week), 7)).getTime()}`,
    training,
  );
  const rows = (training ? 1 : 0) + (body ? 2 : 0) + (nutrition ? 1 : 0);
  const queries = [...(body ? [weights, steps] : []), ...(training ? [workouts] : [])];
  if (queries.some((query) => !query.isError && isUnavailable(query)))
    return <QueryErrorNotice retry={() => undefined} pending />;
  if (queries.some((query) => query.isPending))
    // The same week with its labels in place, so the figures land without moving anything.
    return (
      <div role="status" aria-label="Cargando registros…">
        <CoachWeekGrid
          week={week}
          rows={rows}
          renderDay={() => (
            <div className="coach-register-day" aria-hidden="true">
              {training && (
                <div className="coach-register-training">
                  <strong>Entreno</strong>
                  <Skeleton className="h-4 w-28" />
                </div>
              )}
              {body &&
                ['Pasos', 'Peso'].map((label) => (
                  <div key={label} className="coach-register-metric">
                    <strong>{label}</strong>
                    <span className="inline-block h-4 w-12 animate-pulse rounded-md bg-muted/60" />
                  </div>
                ))}
              {nutrition && <FoodSummarySkeleton />}
            </div>
          )}
        />
      </div>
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
      rows={rows}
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
                    : `${formatBodyAverage(dayOf(weights.data, index)!)} kg`}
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
