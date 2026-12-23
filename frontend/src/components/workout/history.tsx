import '@/styles/exercise-library.css';
import { useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useNearEnd } from '@/hooks/use-near-end';
import { Search } from 'lucide-react';
import { bestOf, datesNamed, exercisesNamed, noteWith } from '@/lib/workout/historySearch';
import { useSettled } from '@/hooks/use-settled';
import toast from 'react-hot-toast';
import React from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { EmptyCard } from '@/components/workout/dashboard';
import { useExerciseMap } from '@/lib/workout/use-exercise-map';
import { QueryErrorNotice } from '@/components/QueryErrorNotice';
import { useWorkoutStore } from '@/lib/workout/store';
import { HistoryItem } from './history-item';
import { WorkoutHistoryDetail } from './history-detail';

import {
  isUnavailable,
  RECORD_DAYS,
  useDoneExercises,
  useWorkout,
  useWorkoutHistory,
  useDeleteWorkout,
  useNamedExercises,
  useRecentWorkouts,
  workoutHistoryQuery,
} from '@/lib/workout/api';

const SEARCH_WAIT_MS = 300;
const NO_WORKOUTS: import('@/lib/workout/types').RecentWorkout[] = [];

/** Kept when the history is left: every page still held is asked for again on coming back. */
const PAGES_KEPT = 5;
const dayOf = (at: number | string) => new Date(at).toDateString();

function HistoryView() {
  const queryClient = useQueryClient();
  React.useEffect(
    () => () => {
      const { queryKey } = workoutHistoryQuery;
      const state = queryClient.getQueryState<InfiniteData<unknown>>(queryKey);
      if (!state?.data || state.data.pages.length <= PAGES_KEPT) return;
      queryClient.setQueryData(
        queryKey,
        (list) =>
          list && {
            pages: list.pages.slice(0, PAGES_KEPT),
            pageParams: list.pageParams.slice(0, PAGES_KEPT),
          },
        { updatedAt: state.isInvalidated ? 0 : state.dataUpdatedAt },
      );
    },
    [queryClient],
  );
  const catalog = useExerciseMap();
  const { data: recent = NO_WORKOUTS } = useRecentWorkouts(RECORD_DAYS);
  const [typed, setTyped] = React.useState('');
  const text = useSettled(typed.trim(), SEARCH_WAIT_MS);
  const done = useDoneExercises(typed.trim().length >= 2);
  // The year at hand has what was done since that list was read, and stands in if it cannot be.
  const doneIds = React.useMemo(
    () =>
      new Set([
        ...(done.data ?? []),
        ...recent.flatMap((workout) => workout.exercises.map((e) => e.exerciseId)),
      ]),
    [done.data, recent],
  );
  const search = React.useMemo(
    () =>
      text.length < 2
        ? undefined
        : { text, exerciseIds: exercisesNamed(text, catalog, doneIds), dates: datesNamed(text) },
    [text, catalog, doneIds],
  );
  const query = useWorkoutHistory(search);
  // The results of the search before, while this one is on its way.
  const stale = query.isPlaceholderData || (!!search && done.isLoading);
  const { data, isLoading, hasNextPage, fetchNextPage, isFetchingNextPage } = query;
  // Ten or fewer are in sight: there is nothing to look for.
  const [many, setMany] = React.useState(false);
  if (hasNextPage && !many) setMany(true);
  // Pages are cut by position: a workout done meanwhile pushes the last one into the next page too.
  const history = React.useMemo(() => {
    const byId = new Map<string, import('@/lib/workout/types').CompletedWorkout>();
    for (const page of data?.pages ?? []) for (const w of page.content) byId.set(w.id, w);
    return [...byId.values()];
  }, [data]);
  const perDay = React.useMemo(() => {
    const days = new Map<string, number>();
    for (const w of history) days.set(dayOf(w.startedAt), (days.get(dayOf(w.startedAt)) ?? 0) + 1);
    return days;
  }, [history]);
  const endRef = useNearEnd(
    !!hasNextPage && !stale && !query.isFetching && !query.isError,
    () => void fetchNextPage(),
  );
  const customExercises = useNamedExercises();
  const deleteWorkout = useDeleteWorkout();

  const startFromHistory = useWorkoutStore((s) => s.startFromHistory);
  const editWorkout = useWorkoutStore((s) => s.editWorkout);
  const active = useWorkoutStore((s) => s.active);
  const startEmpty = useWorkoutStore((s) => s.startEmpty);
  const deleteHistory = (id: string) => deleteWorkout.mutate(id);
  const detailId = useWorkoutStore((s) => s.detailId);
  const setDetailId = useWorkoutStore((s) => s.setDetailId);
  const [deletingId, setDeletingId] = React.useState<string | null>(null);
  const settings = useWorkoutStore((s) => s.settings);
  const showRpe = settings?.showRpe ?? false;
  const listed = history.find((w) => w.id === detailId);
  const elsewhere = useWorkout(detailId && data && !listed ? detailId : null);
  const at = listed ? history.indexOf(listed) : -1;
  // Going back workout by workout, the next page is there before the last one is reached.
  const nearLast = at >= 0 && at >= history.length - 2;
  React.useEffect(() => {
    if (nearLast && hasNextPage && !stale && !query.isFetching && !query.isError)
      void fetchNextPage();
  }, [nearLast, hasNextPage, stale, query.isFetching, query.isError, fetchNextPage]);
  const detail = listed ?? (detailId && elsewhere?.id === detailId ? elsewhere : null);
  // Records compare against the whole last year, not the pages loaded so far; an older workout has
  // nothing to compare with and claims none.
  const recordHistory = detail && recent.some((w) => w.id === detail.id) ? recent : NO_WORKOUTS;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {(many || typed) && (
        <div className="ex-search">
          <Search size={16} className="ex-search-icon" aria-hidden="true" />
          <input
            type="search"
            className="form-input"
            aria-label="Buscar en el historial"
            placeholder="Entreno, ejercicio, nota o fecha"
            enterKeyHint="search"
            autoCorrect="off"
            maxLength={60}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
        </div>
      )}
      {isLoading || (stale && !history.length && query.fetchStatus !== 'paused') ? (
        <ul
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem',
            padding: 0,
            margin: 0,
            listStyle: 'none',
          }}
        >
          {[1, 2, 3].map((i) => (
            <li key={i}>
              <article className="card" style={{ padding: '1rem', overflow: 'hidden' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                  }}
                >
                  <div>
                    <Skeleton className="h-5 w-40 mb-2" />
                    <Skeleton className="h-3 w-24" />
                  </div>
                </div>
                <div
                  style={{
                    marginTop: '1rem',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, 1fr)',
                    gap: '0.5rem',
                  }}
                >
                  <Skeleton className="h-12 w-full rounded-md" />
                  <Skeleton className="h-12 w-full rounded-md" />
                  <Skeleton className="h-12 w-full rounded-md" />
                </div>
                <div className="mt-4 flex gap-2">
                  <Skeleton className="h-3 w-16" />
                  <Skeleton className="h-3 w-16" />
                  <Skeleton className="h-3 w-16" />
                </div>
              </article>
            </li>
          ))}
        </ul>
      ) : isUnavailable(query) || (query.isPlaceholderData && query.fetchStatus === 'paused') ? (
        <QueryErrorNotice pending={query.isFetching} retry={() => void query.refetch()} />
      ) : history.length === 0 && search ? (
        <p className="food-results-none">Sin resultados</p>
      ) : history.length === 0 ? (
        <EmptyCard
          title="Sin entrenos"
          action={
            !active && (
              <button type="button" className="btn btn-primary" onClick={() => startEmpty()}>
                Entrenar
              </button>
            )
          }
        />
      ) : (
        <ul className="wk-history" data-stale={stale || undefined}>
          <li className="wk-history-head" aria-hidden="true">
            <span>Sesión</span>
            <span>Ejercicios</span>
            <span>Volumen</span>
            <span>Series</span>
            <span>Tiempo</span>
          </li>
          {history.map((w: import('@/lib/workout/types').CompletedWorkout) => (
            <HistoryItem
              key={w.id}
              w={w}
              match={search && (bestOf(w, search.exerciseIds, catalog) ?? noteWith(w, search.text))}
              catalog={catalog}
              customExercises={customExercises}
              setDetailId={setDetailId}
              editWorkout={editWorkout}
              startFromHistory={startFromHistory}
              deleteHistory={(id) => setDeletingId(id)}
              active={active}
              withTime={(perDay.get(dayOf(w.startedAt)) ?? 0) > 1}
            />
          ))}

          {hasNextPage && (
            <button
              ref={endRef}
              className="btn btn-secondary"
              style={{
                width: '100%',
                padding: '1rem',
                marginTop: '1rem',
                fontWeight: 600,
                display: 'flex',
                justifyContent: 'center',
              }}
              onClick={() => fetchNextPage()}
              disabled={isFetchingNextPage}
            >
              {isFetchingNextPage
                ? 'Cargando…'
                : query.isFetchNextPageError
                  ? 'No se han podido cargar. Reintentar'
                  : 'Cargar más entrenamientos'}
            </button>
          )}
        </ul>
      )}

      <WorkoutHistoryDetail
        detail={detail}
        history={recordHistory}
        catalog={catalog}
        showRpe={showRpe}
        setDetailId={setDetailId}
        setDeletingId={setDeletingId}
        startFromHistory={startFromHistory}
        beside={at >= 0 ? { older: history[at + 1]?.id, newer: history[at - 1]?.id } : undefined}
        onEdit={(workout) => {
          if (active) {
            toast.error('Termina el entreno actual primero');
            return;
          }
          setDetailId(null);
          editWorkout(workout);
        }}
      />

      <AlertDialog open={deletingId !== null} onOpenChange={(open) => !open && setDeletingId(null)}>
        <AlertDialogContent
          className="card"
          style={{
            maxWidth: '400px',
            background: 'var(--bg-card)',
            border: '1px solid var(--border-medium)',
            borderRadius: '16px',
            padding: '1.5rem',
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle
              style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--text-primary)' }}
            >
              ¿Borrar entrenamiento?
            </AlertDialogTitle>
            <AlertDialogDescription
              style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: '0.5rem' }}
            >
              Tendrás unos segundos para deshacerlo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter
            style={{
              marginTop: '1.25rem',
              display: 'flex',
              gap: '0.75rem',
              justifyContent: 'flex-end',
            }}
          >
            <AlertDialogCancel className="btn btn-secondary" onClick={() => setDeletingId(null)}>
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              className="btn btn-danger btn-press"
              onClick={() => {
                if (deletingId) {
                  deleteHistory(deletingId);
                  if (detailId === deletingId) {
                    setDetailId(null);
                  }
                  setDeletingId(null);
                }
              }}
            >
              Borrar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export default HistoryView;
