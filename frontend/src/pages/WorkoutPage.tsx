import { useWorkoutPersistenceError, useUnclaimedWorkoutBackup } from '../lib/workout/storage';
import { useSearchParams } from 'react-router-dom';
import { useDeferredValue, Suspense, useEffect, useRef, useState } from 'react';
import { scrollPageToTop } from '../lib/pageScroll';
import { lazyWithRetry } from '../utils/lazyWithRetry';
import { workoutHome, workoutViews } from '../utils/routePreload';
import { useWarmCode } from '../hooks/use-warm-code';
import { useShortcut } from '../hooks/use-shortcut';
import { useWorkoutStore, useWorkoutHydrated } from '../lib/workout/store';
import { SegmentedControl } from '../components/ui/segmented-control';
import { Loader2 } from 'lucide-react';
import ErrorBoundary from '../components/ErrorBoundary';
import { useExerciseCatalog } from '../lib/workout/exercises';
import { PendingWorkouts } from '../components/workout/PendingWorkouts';
import { TabActionSlot } from '../components/workout/tab-action';
import {
  WorkoutHomeSkeleton,
  WorkoutPageSkeleton,
} from '../components/workout/skeletons/WorkoutPageSkeleton';
import '../styles/athlete-workout.css';

const Dashboard = lazyWithRetry(workoutHome);
const ActiveWorkout = lazyWithRetry(workoutViews.active);
const HistoryView = lazyWithRetry(workoutViews.history);
const TemplatesView = lazyWithRetry(workoutViews.templates);
const ExercisesView = lazyWithRetry(workoutViews.exercises);

const VIEW_OPTIONS = [
  { label: 'Resumen', value: 'home' },
  { label: 'Historial', value: 'history' },
  { label: 'Plantillas', value: 'templates' },
  { label: 'Ejercicios', value: 'exercises' },
];

const OPENS = Object.values(workoutViews);

export default function WorkoutPage() {
  useWarmCode(OPENS);
  const hydrated = useWorkoutHydrated();
  const persistenceError = useWorkoutPersistenceError();
  const unclaimedBackup = useUnclaimedWorkoutBackup();
  const tab = useWorkoutStore((s) => s.tab);
  // The tab lights up at once and its view is painted behind, without holding the tap. The session in
  // progress has no tabs: it goes in and out in one go.
  const later = useDeferredValue(tab);
  const view = tab === 'train' || later === 'train' ? tab : later;
  // Cada pestaña empieza arriba: se puede llegar a ellas desde el pie de otra («Ver todo»).
  const shownTab = useRef(view);
  useEffect(() => {
    if (shownTab.current === view) return;
    shownTab.current = view;
    scrollPageToTop();
  }, [view]);
  // The icon's «Empezar entreno»: one under way is gone back to, never replaced; without one, Resumen
  // starts what its own button would.
  const underWay = useWorkoutStore((s) => !!s.active);
  const [params, setParams] = useSearchParams();
  const asked = params.has('abrir');
  const sentHome = useRef(false);
  useShortcut(hydrated && underWay, () => useWorkoutStore.getState().setTab('train'));
  useEffect(() => {
    if (!asked || !hydrated || underWay) {
      sentHome.current = false;
      return;
    }
    const sent = sentHome.current;
    sentHome.current = true;
    if (tab === 'home') return; // already there: setting it again would close the sheet just opened
    if (!sent) useWorkoutStore.getState().setTab('home');
    // Another tab was picked while it waited: the shortcut is dropped, not kept for later.
    else setParams({}, { replace: true });
  }, [asked, hydrated, underWay, tab, setParams]);
  const [actionSlot, setActionSlot] = useState<HTMLDivElement | null>(null);
  const { data: exercises, isLoading, isError, refetch } = useExerciseCatalog();
  const pageTitle = <h1 className="page-title-desktop">Entreno</h1>;
  // Resumen and Ejercicios put their sections at h3, so the view's name fills the h2 level.
  const viewTitle = VIEW_OPTIONS.find((o) => o.value === tab)?.label;

  if (!hydrated || isLoading) {
    return (
      <>
        {pageTitle}
        <WorkoutPageSkeleton />
      </>
    );
  }

  if (isError || !exercises) {
    return (
      <>
        {pageTitle}
        <div
          className="p-6 text-center flex flex-col items-center justify-center gap-4 my-8 bg-red-950/20 border border-red-800/40 rounded-2xl"
          role="alert"
          aria-live="assertive"
        >
          <p className="text-red-400 font-medium">No se pudo cargar el catálogo de ejercicios.</p>
          <button
            type="button"
            onClick={() => refetch()}
            className="btn btn-secondary px-4 py-2 text-sm"
            aria-label="Reintentar carga del catálogo de ejercicios"
          >
            Reintentar
          </button>
        </div>
      </>
    );
  }

  return (
    <ErrorBoundary>
      {pageTitle}
      {persistenceError && (
        <p role="alert" className="p-4 mb-4 border rounded-lg">
          {persistenceError}
        </p>
      )}
      {unclaimedBackup && (
        <aside role="status" className="p-4 mb-4 border rounded-lg">
          <p>
            Hay una copia local de entrenamiento sin una cuenta identificada. Puedes descargarla
            para conservarla.
          </p>
          <button
            type="button"
            className="btn btn-secondary mt-2"
            onClick={() => {
              const url = URL.createObjectURL(
                new Blob([unclaimedBackup], { type: 'application/json' }),
              );
              const anchor = document.createElement('a');
              anchor.href = url;
              anchor.download = 'ascension-entrenamiento-sin-cuenta.json';
              anchor.click();
              setTimeout(() => URL.revokeObjectURL(url), 0);
            }}
          >
            Descargar copia local
          </button>
        </aside>
      )}
      {tab !== 'train' && <PendingWorkouts />}
      <div className="workout-page-wrapper">
        {tab !== 'train' && (
          <div className="workout-tabs-row">
            <SegmentedControl
              options={VIEW_OPTIONS}
              value={tab}
              onChange={(val) =>
                useWorkoutStore
                  .getState()
                  .setTab(val as 'home' | 'history' | 'templates' | 'exercises' | 'train')
              }
            />
            <div ref={setActionSlot} className="workout-tab-action" />
          </div>
        )}
        {viewTitle && <h2 className="sr-only">{viewTitle}</h2>}

        <TabActionSlot.Provider value={tab === 'train' ? undefined : actionSlot}>
          <Suspense
            key={view}
            fallback={
              view === 'home' ? (
                <WorkoutHomeSkeleton />
              ) : (
                <div style={{ display: 'flex', justifyContent: 'center', padding: '2rem' }}>
                  <Loader2 className="w-8 h-8 animate-spin text-gray-500" />
                </div>
              )
            }
          >
            {view === 'train' ? (
              <ActiveWorkout />
            ) : view === 'templates' ? (
              <TemplatesView />
            ) : view === 'history' ? (
              <HistoryView />
            ) : view === 'exercises' ? (
              <ExercisesView />
            ) : (
              <Dashboard />
            )}
          </Suspense>
        </TabActionSlot.Provider>
      </div>
    </ErrorBoundary>
  );
}
