import { formatSessionLength } from '@/lib/workout/format';
import { Dumbbell, Search } from 'lucide-react';
import { WorkoutReview } from './WorkoutReview';
import { CommentBox } from './ProgramSessions';
import { useMemo, useState } from 'react';
import { YEAR_DAYS, daysAgo, useClientData, useClientNamedExercises } from '../../lib/coach/api';
import { useDebouncedValue } from '../../hooks/use-debounced-value';
import { useExerciseCatalog, getExerciseMap } from '../../lib/workout/exercises';
import { ActivityHeatmap } from '../workout/heatmap';
import { BodyHeatmap } from '../workout/body-heatmap';
import {
  completedSets,
  setsText,
  formatDay,
  formatVolume,
  sessionVolume,
} from '../../lib/workout/format';
import type { CompletedWorkout } from '../../lib/workout/types';
import { Stat, QueryState, num } from './ClientSection';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { isUnavailable } from '@/lib/workout/api';
import { QueryErrorNotice } from '@/components/QueryErrorNotice';

interface WorkoutPage {
  content: CompletedWorkout[];
  totalPages: number;
  totalElements: number;
}

interface WorkoutStats {
  totalWorkouts: number;
  totalDurationSeconds: number;
  totalVolume: number;
  totalSets: number;
}

export default function TrainingSection({
  linkId,
  view,
}: {
  linkId: string;
  /** One thing at a time: the list of sessions, or the totals and the heatmaps. */
  view: 'history' | 'stats';
}) {
  const [page, setPage] = useState(0);
  const [origin, setOrigin] = useState('ALL');
  const [search, setSearch] = useState('');
  // One request when the typing pauses, not one per letter; the list stays while the next page loads.
  const query = useDebouncedValue(search.trim(), 300);
  const history = useClientData<WorkoutPage>(
    linkId,
    `workouts?page=${page}&size=15&origin=${origin}&search=${encodeURIComponent(query)}`,
    view === 'history',
    { keepPrevious: true },
  );
  const stats = useClientData<WorkoutStats>(linkId, 'workouts/stats', view === 'stats');
  // Rounded to the day: the same key as the powerlifting charts, and the same all day.
  const [since] = useState(() => daysAgo(YEAR_DAYS));
  const recent = useClientData<CompletedWorkout[]>(
    linkId,
    `workouts/recent?since=${since}`,
    view === 'stats',
  );
  const custom = useClientNamedExercises(linkId);
  const catalog = useExerciseCatalog();
  const exerciseMap = useMemo(
    () => getExerciseMap(custom.data ?? [], catalog.data ?? []),
    [custom.data, catalog.data],
  );
  const s = stats.data;

  return (
    <section className="tr" data-view={view}>
      {view === 'history' && (
        <>
          <div className="tr-history-filters flex flex-wrap items-end gap-3 mb-3">
            <label className="coach-search">
              <Search size={16} aria-hidden />
              <input
                type="search"
                aria-label="Buscar por nombre"
                placeholder="Buscar entreno"
                maxLength={120}
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(0);
                }}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Origen
              <Select
                className="form-input min-h-11"
                value={origin}
                onChange={(e) => {
                  setOrigin(e.target.value);
                  setPage(0);
                }}
              >
                <option value="ALL">Todos</option>
                <option value="PRESCRIBED">Pautados</option>
                <option value="FREE">Libres</option>
              </Select>
            </label>
          </div>
          <QueryState of={[history]} loading={false} />
          {history.isLoading && (
            <ul className="tr-history" role="status" aria-label="Cargando entrenamientos…">
              {Array.from({ length: 10 }, (_, i) => (
                <li key={i} aria-hidden="true">
                  <div className="tr-history-row">
                    <Skeleton className="h-4 w-20" />
                    <Skeleton className="h-4 w-40" />
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-4 w-14" />
                  </div>
                </li>
              ))}
            </ul>
          )}
          {history.data?.content.length === 0 && (
            <div className="day-empty">
              <Dumbbell size={28} strokeWidth={1.5} aria-hidden />
              <p>Sin entrenos todavía</p>
            </div>
          )}
          <ul className="tr-history" aria-busy={history.isPlaceholderData || undefined}>
            {history.data?.content.map((workout) => (
              <HistoryRow
                key={workout.id}
                linkId={linkId}
                workout={workout}
                exerciseName={(id) => exerciseMap.get(id)?.name ?? 'Ejercicio'}
              />
            ))}
          </ul>
          {history.data && history.data.totalPages > 1 && (
            <nav className="tr-history-pages" aria-label="Páginas de entrenamientos">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={page === 0}
                onClick={() => setPage(page - 1)}
              >
                Anterior
              </button>
              <span>
                Página {page + 1} de {history.data.totalPages} · {history.data.totalElements}{' '}
                entrenamientos
              </span>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={page + 1 >= history.data.totalPages}
                onClick={() => setPage(page + 1)}
              >
                Siguiente
              </button>
            </nav>
          )}
        </>
      )}
      {view === 'stats' && (
        <div className="tr-stats">
          {s && (
            <div className="tr-stats-totals">
              <Stat label="Entrenos en total" value={num(s.totalWorkouts)} />
              <Stat label="Tiempo" value={formatSessionLength(s.totalDurationSeconds * 1000)} />
              <Stat label="Series" value={num(s.totalSets)} />
              <Stat label="Volumen" value={formatVolume(s.totalVolume)} />
            </div>
          )}
          <QueryState of={[recent]} />
          {recent.data && recent.data.length > 0 && (
            <div className="tr-stats-maps">
              <ActivityHeatmap history={recent.data} />
              <BodyHeatmap history={recent.data} customExercises={custom.data ?? []} />
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/**
 * One session of the history. Its detail and the coach's comment load when it is opened: a page of ten
 * used to ask for ten comments nobody had looked at.
 */
function HistoryRow({
  linkId,
  workout,
  exerciseName,
}: {
  linkId: string;
  workout: CompletedWorkout;
  exerciseName: (id: string) => string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <details onToggle={(event) => setOpen(event.currentTarget.open)}>
        <summary className="tr-history-row">
          <time>{formatDay(workout.startedAt)}</time>
          <strong>{workout.name || 'Entrenamiento'}</strong>
          <span>
            {setsText(completedSets(workout.exercises))}
            {sessionVolume(workout.exercises) > 0 &&
              ` · ${formatVolume(sessionVolume(workout.exercises))}`}
          </span>
          <span className="tr-history-origin" data-free={workout.programDayId ? undefined : ''}>
            {workout.programDayId ? 'Pautado' : 'Libre'}
          </span>
        </summary>
        {open && (
          <>
            <WorkoutReview workout={workout} exerciseName={exerciseName} linkId={linkId} />
            <HistoryComment
              linkId={linkId}
              workoutId={workout.id}
              contexts={workout.exercises.map((exercise) => ({
                name: exerciseName(exercise.exerciseId),
                sets: exercise.sets.length,
              }))}
            />
          </>
        )}
      </details>
    </li>
  );
}

function HistoryComment({
  linkId,
  workoutId,
  contexts,
}: {
  linkId: string;
  workoutId: string;
  contexts: { name: string; sets: number }[];
}) {
  const comment = useClientData<{ text: string }>(
    linkId,
    `workouts/${encodeURIComponent(workoutId)}/comment`,
    true,
  );
  if (!comment.isError && isUnavailable(comment))
    return <QueryErrorNotice retry={() => void comment.refetch()} pending />;
  if (comment.isPending)
    return (
      <p role="status" className="state-loading">
        Cargando comentario…
      </p>
    );
  if (comment.isError)
    return (
      <p role="alert">
        No se pudo cargar el comentario.{' '}
        <button type="button" className="btn btn-secondary" onClick={() => void comment.refetch()}>
          Reintentar
        </button>
      </p>
    );
  return (
    <CommentBox
      key={comment.data.text}
      linkId={linkId}
      workoutId={workoutId}
      assignmentId="history"
      saved={comment.data.text || null}
      contexts={contexts}
    />
  );
}
