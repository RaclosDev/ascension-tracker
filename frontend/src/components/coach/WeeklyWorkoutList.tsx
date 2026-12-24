import { useMemo } from 'react';
import { Skeleton } from '../ui/skeleton';
import { addDays, format, parseISO } from 'date-fns';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useClientNamedExercises, useClientData } from '../../lib/coach/api';
import { useExerciseCatalog, getExerciseMap } from '../../lib/workout/exercises';
import type { CompletedWorkout, RecentWorkout } from '../../lib/workout/types';
import { WorkoutReview } from './WorkoutReview';
import { WorkoutComment } from './DayComments';
import type { TodayDay } from '../../lib/coach/today';
import { QueryErrorNotice } from '../QueryErrorNotice';
import { ExerciseThumb } from '../workout/ExerciseThumbs';
import { WorkoutSessionStats } from '../workout/WorkoutSessionSummary';
import {
  completedSets,
  formatDay,
  formatSessionLength,
  formatVolume,
  sessionVolume,
  setsText,
} from '../../lib/workout/format';
import { es } from 'date-fns/locale';
import { CoachPageHeader } from './CoachWorkspace';
import { shiftWeek, weekDate } from '../../lib/coach/weeks';
import { doseUnit } from '../../lib/workout/hold';
import { doneText } from '../../lib/coach/exerciseHistory';
import { isUnavailable } from '@/lib/workout/api';

export function WeeklyWorkoutList({
  linkId,
  week,
  current = false,
  workoutHref,
  onOpenWeek,
}: {
  linkId: string;
  week: string;
  /** The week being looked at, marked like Tracking semanal marks the current one. */
  current?: boolean;
  workoutHref: (workoutId: string) => string;
  onOpenWeek: (week: string) => void;
}) {
  const monday = parseISO(week);
  const query = useClientData<RecentWorkout[]>(
    linkId,
    `workouts/recent?since=${monday.getTime()}&until=${addDays(monday, 7).getTime()}`,
    true,
  );
  const custom = useClientNamedExercises(linkId);
  const catalog = useExerciseCatalog();
  const names = useMemo(
    () => getExerciseMap(custom.data ?? [], catalog.data ?? []),
    [custom.data, catalog.data],
  );
  const workouts = (query.data ?? [])
    .filter(
      (workout) =>
        workout.startedAt >= monday.getTime() && workout.startedAt < addDays(monday, 7).getTime(),
    )
    .sort((a, b) => a.startedAt - b.startedAt);
  const heading = (
    <h2>
      <span className="sr-only">Semana del </span>
      {format(monday, 'd MMM', { locale: es })}
      {current && <span className="ew-current">Actual</span>}
    </h2>
  );
  if (!query.isError && isUnavailable(query))
    return <QueryErrorNotice retry={() => void query.refetch()} pending />;
  if (query.isPending)
    // The week's totals and a few session cards, in place: what arrives fills them instead of pushing.
    return (
      <>
        <header className="ew-head">
          {heading}
          <dl className="ew-sum" aria-hidden="true">
            {['Entrenos', 'Series', 'Volumen', 'Tiempo'].map((label) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>
                  <span className="inline-block h-4 w-10 animate-pulse rounded-md bg-muted/60 align-middle" />
                </dd>
              </div>
            ))}
          </dl>
        </header>
        <ol className="ew-sessions" role="status" aria-label="Cargando entrenos…">
          {Array.from({ length: 3 }, (_, i) => (
            <li key={i} aria-hidden="true">
              <div className="ew-session">
                <span className="ew-session-head">
                  <Skeleton className="h-3.5 w-12" />
                  <Skeleton className="h-4 w-40" />
                </span>
                <Skeleton className="h-3.5 w-32" />
                <span className="ew-session-list">
                  {Array.from({ length: 4 }, (_, j) => (
                    <Skeleton key={j} className="h-4" />
                  ))}
                </span>
              </div>
            </li>
          ))}
        </ol>
      </>
    );
  if (query.isError)
    return (
      <>
        <header className="ew-head">{heading}</header>
        <QueryErrorNotice retry={() => void query.refetch()} pending={query.isFetching} />
      </>
    );
  const sets = workouts.reduce((sum, w) => sum + completedSets(w.exercises), 0);
  const volume = workouts.reduce((sum, w) => sum + sessionVolume(w.exercises), 0);
  const time = workouts.reduce((sum, w) => sum + (w.finishedAt - w.startedAt), 0);
  return (
    <>
      <header className="ew-head">
        {heading}
        <dl className="ew-sum">
          <div>
            <dt>{workouts.length === 1 ? 'Entreno' : 'Entrenos'}</dt>
            <dd role="status">
              {workouts.length}
              <span className="sr-only">
                {workouts.length === 1 ? ' entreno registrado' : ' entrenos registrados'}
              </span>
            </dd>
          </div>
          <div>
            <dt>{sets === 1 ? 'Serie' : 'Series'}</dt>
            <dd>{sets}</dd>
          </div>
          <div>
            <dt>Volumen</dt>
            <dd>{volume ? formatVolume(volume) : '—'}</dd>
          </div>
          <div>
            <dt>Tiempo</dt>
            <dd>{time ? formatSessionLength(time) : '—'}</dd>
          </div>
        </dl>
      </header>
      {workouts.length === 0 ? (
        <LastTrainedWeek linkId={linkId} week={week} onOpen={onOpenWeek} />
      ) : (
        <ol className="ew-sessions">
          {workouts.map((workout) => (
            <li key={workout.id}>
              <Link className="ew-session" to={workoutHref(workout.id)}>
                <span className="ew-session-head">
                  <small>{format(workout.startedAt, 'EEE d', { locale: es })}</small>
                  <strong>{workout.name || 'Entrenamiento'}</strong>
                  <ArrowRight size={15} aria-hidden />
                </span>
                <span className="ew-session-meta">
                  {setsText(completedSets(workout.exercises))} ·{' '}
                  {formatSessionLength(workout.finishedAt - workout.startedAt)}
                  {sessionVolume(workout.exercises) > 0 &&
                    ` · ${formatVolume(sessionVolume(workout.exercises))}`}
                </span>
                <span className="ew-session-list" role="list" aria-label="Ejercicios">
                  {workout.exercises.map((exercise) => (
                    <span key={exercise.id} role="listitem">
                      <span className="ew-exercise">
                        <ExerciseThumb src={names.get(exercise.exerciseId)?.gifUrl} />
                        <span>{names.get(exercise.exerciseId)?.name ?? 'Ejercicio'}</span>
                      </span>
                      <span>
                        {doneText(
                          exercise.sets,
                          doseUnit({
                            exerciseId: exercise.exerciseId,
                            exerciseName: names.get(exercise.exerciseId)?.name,
                          }),
                        ) || 'sin series'}
                      </span>
                    </span>
                  ))}
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

/** How far back an empty week looks for the last session. */
const LOOK_BACK_WEEKS = 26;

/** An empty week is a dead end: it says when they last trained and takes the coach there. */
function LastTrainedWeek({
  linkId,
  week,
  onOpen,
}: {
  linkId: string;
  week: string;
  onOpen: (week: string) => void;
}) {
  const since = parseISO(shiftWeek(week, -LOOK_BACK_WEEKS)).getTime();
  const query = useClientData<RecentWorkout[]>(
    linkId,
    `workouts/recent?since=${since}&until=${parseISO(week).getTime()}`,
    true,
  );
  const last = Math.max(0, ...(query.data ?? []).map((workout) => workout.startedAt));
  return (
    <div className="week-empty">
      <p>Sin entrenos registrados esta semana.</p>
      {last > 0 && (
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => onOpen(weekDate(new Date(last)))}
        >
          Ver el último, del {format(last, "d 'de' MMMM", { locale: es })}
        </button>
      )}
    </div>
  );
}

export function WeeklyWorkoutDetail({ linkId, workoutId }: { linkId: string; workoutId: string }) {
  const path = `workouts/${encodeURIComponent(workoutId)}`;
  const query = useClientData<CompletedWorkout>(linkId, path, true);
  const hasProgram = Boolean(query.data?.programDayId);
  const prescription = useClientData<TodayDay | null>(linkId, `${path}/prescription`, hasProgram);
  const custom = useClientNamedExercises(linkId);
  const catalog = useExerciseCatalog();
  const names = useMemo(
    () => getExerciseMap(custom.data ?? [], catalog.data ?? []),
    [custom.data, catalog.data],
  );
  if ([query, custom, catalog].some((asked) => !asked.isError && isUnavailable(asked)))
    return <QueryErrorNotice retry={() => undefined} pending />;
  if (query.isPending || custom.isPending || catalog.isPending)
    return (
      <p role="status" className="state-loading">
        Cargando entrenos…
      </p>
    );
  if (query.isError || custom.isError || catalog.isError)
    return (
      <QueryErrorNotice
        retry={() => {
          void query.refetch();
          void custom.refetch();
          void catalog.refetch();
        }}
        pending={query.isFetching || custom.isFetching || catalog.isFetching}
      />
    );
  return (
    <article className="coach-workout-review-page">
      <CoachPageHeader level={2} title={query.data.name || 'Entrenamiento'}>
        <div className="coach-workout-detail-client">
          <time dateTime={format(query.data.startedAt, 'yyyy-MM-dd')}>
            {formatDay(query.data.startedAt)}
          </time>
        </div>
      </CoachPageHeader>
      <div className="card coach-workout-review-stats">
        <WorkoutSessionStats workout={query.data} catalog={names} />
      </div>
      <WorkoutComment
        key={workoutId}
        linkId={linkId}
        workoutId={workoutId}
        add
        label="Comentar el entreno"
      />
      <div className="coach-quick-workout-detail">
        {hasProgram && prescription.isLoading ? (
          <p role="status" className="state-loading">
            Cargando pauta del entrenador…
          </p>
        ) : (
          <>
            {hasProgram && isUnavailable(prescription) && (
              <QueryErrorNotice
                retry={() => void prescription.refetch()}
                pending={prescription.isFetching}
              />
            )}
            {!prescription.data && (
              <p className="coach-muted">
                {hasProgram ? 'Pauta original no disponible' : 'Entreno libre'}
              </p>
            )}
            {prescription.data?.notes?.trim() && (
              <p className="wr-note">{prescription.data.notes}</p>
            )}
            <WorkoutReview
              linkId={linkId}
              workout={query.data}
              exerciseName={(id) => names.get(id)?.name ?? 'Ejercicio'}
              prescribed={prescription.data?.exercises}
            />
          </>
        )}
      </div>
    </article>
  );
}
