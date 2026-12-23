import { toPrescribedDay, useTodayPlans } from '@/lib/coach/today';
import { useBackCloses } from '@/hooks/use-back-closes';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { addDays, format, isToday, isYesterday, startOfWeek } from 'date-fns';
import { es } from 'date-fns/locale';
import { ArrowRight, Play, Repeat2, X } from 'lucide-react';
import { ActivityHeatmap } from '@/components/workout/heatmap';
import { MonthSheet } from '@/components/workout/MonthSheet';
import { MuscleRecovery } from '@/components/workout/muscle-recovery';
import { BodyHeatmap } from '@/components/workout/body-heatmap';
import { useExerciseMap } from '@/lib/workout/use-exercise-map';
import { sessionName } from '@/lib/workout/sessionName';
import { useLocalToday } from '@/hooks/use-local-today';
import { useSheetDrag } from '@/hooks/use-sheet-drag';
import { useShortcut } from '@/hooks/use-shortcut';
import { QueryErrorNotice } from '@/components/QueryErrorNotice';
import {
  completedSets,
  formatSessionLength,
  formatVolume,
  loadText,
  sessionLoad,
  sessionVolume,
} from '@/lib/workout/format';
import type { Template, RecentWorkout } from '@/lib/workout/types';
import { useWorkoutStore } from '@/lib/workout/store';
import {
  isUnavailable,
  useRecentWorkouts,
  useWorkoutTemplates,
  useNamedExercises,
} from '@/lib/workout/api';
import { WorkoutHomeSkeleton } from '@/components/workout/skeletons/WorkoutPageSkeleton';
import { PowerliftingCard } from '@/components/workout/PowerliftingCard';
import { useMyCoaches } from '@/lib/coach/api';
import { TodayProgramCard } from '@/components/workout/TodayProgramCard';
import { ExerciseThumb, ExerciseThumbs } from '@/components/workout/ExerciseThumbs';
import '@/styles/workout-sheets.css';

const DAY_LETTERS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

/** «Hoy», «Ayer» o «Lun 17»: lo justo para situar una sesión reciente. */
function whenLabel(ts: number) {
  if (isToday(ts)) return 'Hoy';
  if (isYesterday(ts)) return 'Ayer';
  // Past a week a bare «mar 1» could be any month's.
  const label = format(ts, Date.now() - ts < 6 * 86_400_000 ? 'EEE d' : 'd MMM', { locale: es });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** Una fila de las hojas de empezar y repetir: qué, cuándo y sus ejercicios en imágenes. */
function SessionRow({
  name,
  detail,
  ids,
  onClick,
}: {
  name: string;
  detail: string;
  ids: string[];
  onClick: () => void;
}) {
  return (
    <button type="button" className="ws-row ws-row-plain" onClick={onClick}>
      <span className="ws-main">
        <span className="ws-name">{name}</span>
        <span className="ws-detail">{detail}</span>
      </span>
      <ExerciseThumbs ids={ids} max={3} />
      <ArrowRight size={16} className="ws-go" aria-hidden="true" />
    </button>
  );
}

const idsOf = (session: { exercises?: { exerciseId: string }[] }) =>
  (session.exercises ?? []).map((e) => e.exerciseId);

/** Lo hecho esta semana (de lunes a hoy) frente a la anterior. */
function useWeek(history: RecentWorkout[]) {
  // The app left open from Sunday to Monday starts the new week by itself.
  const today = useLocalToday();
  return useMemo(() => {
    const start = startOfWeek(new Date(`${today}T12:00:00`), { weekStartsOn: 1 }).getTime();
    const prevStart = addDays(start, -7).getTime();
    // A session belongs to the day it began, the same as in the history.
    const week = history.filter((w) => w.startedAt >= start);
    const prev = history.filter((w) => w.startedAt >= prevStart && w.startedAt < start);
    const days = DAY_LETTERS.map((letter, i) => {
      const from = addDays(start, i).getTime();
      const to = addDays(start, i + 1).getTime();
      // El más reciente del día: el historial va de nuevo a antiguo.
      const last = week.find((w) => w.startedAt >= from && w.startedAt < to);
      return {
        letter,
        date: from,
        workout: last,
        today: isToday(from),
      };
    });
    return {
      count: week.length,
      prevCount: prev.length,
      volume: week.reduce((n, w) => n + sessionVolume(w.exercises), 0),
      time: week.reduce((n, w) => n + (w.finishedAt - w.startedAt), 0),
      sets: week.reduce((n, w) => n + completedSets(w.exercises), 0),
      days,
    };
  }, [history, today]);
}

/** Mid-week «menos» reads as a telling-off: last week's figure is said as it is. */
const compareLabel = (prev: number) => (prev > 0 ? `Anterior: ${prev}` : '');

const NO_WORKOUTS: RecentWorkout[] = [];
const NO_TEMPLATES: Template[] = [];

function Dashboard() {
  const coaches = useMyCoaches();
  const showPowerlifting =
    coaches.data != null &&
    (coaches.data.length === 0 ||
      coaches.data.some((coach) => coach.powerliftingEnabled && coach.permissions.training));
  const recent = useRecentWorkouts(60);
  const history = recent.data ?? NO_WORKOUTS;
  // Without an answer there are no figures: zeros would say the athlete has not trained.
  const unavailable = isUnavailable(recent);
  const { data: templates = NO_TEMPLATES, isSuccess: templatesKnown } = useWorkoutTemplates();
  const customExercises = useNamedExercises();

  const startEmpty = useWorkoutStore((s) => s.startEmpty);
  const startFromTemplate = useWorkoutStore((s) => s.startFromTemplate);
  const startFromHistory = useWorkoutStore((s) => s.startFromHistory);
  const setTab = useWorkoutStore((s) => s.setTab);
  const setDetailId = useWorkoutStore((s) => s.setDetailId);
  const active = useWorkoutStore((s) => s.active);
  const catalog = useExerciseMap();
  const nameOf = (w: RecentWorkout) => sessionName(w, (id) => catalog.get(id)?.name);
  const week = useWeek(history);
  // The same exercises under the same name are one thing to repeat: its latest time.
  const repeatable = useMemo(() => {
    const seen = new Set<string>();
    return history
      .filter((w) => {
        const what = JSON.stringify([
          w.name,
          w.exercises.map((ex) => [ex.exerciseId, ex.variant?.grip, ex.variant?.machine]),
        ]);
        return !seen.has(what) && !!seen.add(what);
      })
      .slice(0, 10);
  }, [history]);

  const startModalOpen = useWorkoutStore((s) => s.startOpen);
  const setStartModalOpen = useWorkoutStore((s) => s.setStartOpen);
  // With the coach's session waiting today, that is the button that leads; this one starts a free one.
  const today = useTodayPlans();
  // Waited for once: the card below asks again for what failed, and going back to grey each time would
  // take it away, bring it back and ask again, for ever.
  const [knowsToday, setKnowsToday] = useState(false);
  const waitingToday = !knowsToday && today.isLoading && today.failureCount === 0;
  if (!knowsToday && !waitingToday) setKnowsToday(true);
  const todayPlans = today.data;
  const coachDay = Array.isArray(todayPlans)
    ? todayPlans.find((plan) => plan.phase === 'ACTIVE' && !!plan.day && !plan.completedWorkoutId)
        ?.day
    : undefined;
  const startFromProgramDay = useWorkoutStore((s) => s.startFromProgramDay);
  useShortcut(!active && (!today.isPending || today.fetchStatus === 'paused'), () =>
    coachDay ? startFromProgramDay(toPrescribedDay(coachDay)) : setStartModalOpen(true),
  );
  const [repeatOpen, setRepeatOpen] = useState(false);
  const [monthOpen, setMonthOpen] = useState(false);
  const startSheet = useSheetDrag(() => setStartModalOpen(false));
  const repeatSheet = useSheetDrag(() => setRepeatOpen(false));
  // With no templates and nothing to repeat there is nothing to choose: straight to the exercises.
  const nothingToChoose =
    recent.isSuccess && templatesKnown && history.length === 0 && templates.length === 0;
  useEffect(() => {
    if (!startModalOpen || !nothingToChoose) return;
    setStartModalOpen(false);
    startEmpty();
  }, [startModalOpen, nothingToChoose, setStartModalOpen, startEmpty]);
  useBackCloses(startModalOpen || repeatOpen);
  useEffect(() => {
    if (!startModalOpen && !repeatOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setStartModalOpen(false);
      setRepeatOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [startModalOpen, repeatOpen, setStartModalOpen]);
  // The body charts and the calendar redo their sums over a year of sessions: opening a sheet
  // («Empezar», «Repetir») must not repaint them.
  const bodyCharts = useMemo(
    () => (
      <section className="wk-body" aria-label="Recuperación y músculos trabajados">
        <MuscleRecovery history={history} customExercises={customExercises} />
        <BodyHeatmap history={history} customExercises={customExercises} />
      </section>
    ),
    [history, customExercises],
  );
  const activity = useMemo(() => <ActivityHeatmap history={history} />, [history]);

  // The coach's day comes in the middle of the page: shown late, it would push the rest down.
  if (recent.isLoading || waitingToday) return <WorkoutHomeSkeleton />;

  return (
    <div className="wk">
      <section className="card wk-hero" aria-labelledby="wk-week-title">
        <div className="wk-hero-week">
          <div className="wk-week-head">
            <div>
              <h2 id="wk-week-title" className="wk-eyebrow">
                Esta semana
              </h2>
              <p className="wk-count">
                {unavailable ? '—' : week.count}
                <span>{week.count === 1 ? 'entreno' : 'entrenos'}</span>
              </p>
              {!unavailable && <p className="wk-compare">{compareLabel(week.prevCount)}</p>}
            </div>
            <div className="wk-quick">
              {history.length > 0 && !active && (
                <button
                  type="button"
                  className="btn btn-secondary wk-quick-repeat"
                  onClick={() => setRepeatOpen(true)}
                  aria-label="Repetir un entreno"
                  title="Repetir un entreno"
                >
                  <Repeat2 size={18} aria-hidden />
                </button>
              )}
              {coachDay && !active && (
                <button
                  type="button"
                  className="btn btn-secondary wk-quick-free"
                  onClick={() => setStartModalOpen(true)}
                  aria-label="Empezar un entreno libre"
                >
                  Libre
                </button>
              )}
              <button
                type="button"
                className="btn btn-primary wk-quick-start"
                onClick={() =>
                  active
                    ? setTab('train')
                    : coachDay
                      ? startFromProgramDay(toPrescribedDay(coachDay))
                      : setStartModalOpen(true)
                }
                aria-label={
                  active
                    ? 'Continuar entreno'
                    : coachDay
                      ? 'Empezar entreno pautado'
                      : 'Empezar entrenamiento'
                }
              >
                <Play size={16} fill="currentColor" aria-hidden />
                {active ? 'Continuar' : 'Empezar'}
              </button>
            </div>
          </div>
          <ol className="wk-days" aria-label="Días entrenados esta semana">
            {week.days.map((d) => {
              const dayName = format(d.date, 'EEEE', { locale: es });
              const workout = d.workout;
              return (
                <li
                  key={d.letter}
                  data-done={workout ? true : undefined}
                  data-today={d.today || undefined}
                  title={format(d.date, "EEEE d 'de' MMMM", { locale: es })}
                >
                  {workout ? (
                    <button
                      type="button"
                      onClick={() => {
                        setDetailId(workout.id);
                        setTab('history');
                      }}
                    >
                      <span aria-hidden="true">{d.letter}</span>
                      <span className="sr-only">
                        {dayName}: entrenado, abrir {workout.name}
                      </span>
                    </button>
                  ) : (
                    <>
                      <span aria-hidden="true">{d.letter}</span>
                      <span className="sr-only">
                        {dayName}: {unavailable ? 'sin datos' : 'sin entreno'}
                      </span>
                    </>
                  )}
                </li>
              );
            })}
          </ol>
        </div>

        <dl className="wk-stats">
          <div>
            <dt>Volumen</dt>
            <dd className="tabular-nums">{unavailable ? '—' : formatVolume(week.volume)}</dd>
          </div>
          <div>
            <dt>Tiempo</dt>
            <dd className="tabular-nums">{week.time > 0 ? formatSessionLength(week.time) : '—'}</dd>
          </div>
          <div>
            <dt>Series</dt>
            <dd className="tabular-nums">{unavailable ? '—' : week.sets}</dd>
          </div>
        </dl>

        <div className="wk-actions">
          {active ? (
            <button
              type="button"
              className="btn btn-primary wk-start"
              onClick={() => setTab('train')}
            >
              <Play size={18} fill="currentColor" aria-hidden /> Continuar entreno
            </button>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-primary wk-start"
                onClick={() =>
                  coachDay
                    ? startFromProgramDay(toPrescribedDay(coachDay))
                    : setStartModalOpen(true)
                }
              >
                <Play size={18} fill="currentColor" aria-hidden />{' '}
                {coachDay ? 'Empezar entreno pautado' : 'Empezar entrenamiento'}
              </button>
              {coachDay && (
                <button
                  type="button"
                  className="btn btn-secondary wk-repeat"
                  onClick={() => setStartModalOpen(true)}
                >
                  <span className="wk-repeat-label">Entreno libre</span>
                </button>
              )}
              {history.length > 0 && (
                <button
                  type="button"
                  className="btn btn-secondary wk-repeat"
                  onClick={() => setRepeatOpen(true)}
                >
                  <Repeat2 size={16} aria-hidden />
                  <span className="wk-repeat-label">Repetir entreno</span>
                </button>
              )}
            </>
          )}
        </div>
      </section>

      {unavailable && (
        <QueryErrorNotice pending={recent.isFetching} retry={() => void recent.refetch()} />
      )}

      {/* The day the coach set, summed up under the week: its start button is the week's own. */}
      {!active && (
        <TodayProgramCard
          exerciseName={(id) => catalog.get(id)?.name ?? id}
          showStart={!coachDay}
        />
      )}

      {monthOpen && <MonthSheet onClose={() => setMonthOpen(false)} />}
      {repeatOpen && (
        <>
          <div
            className="workout-sheet-overlay"
            aria-hidden="true"
            onClick={() => setRepeatOpen(false)}
          />
          <div
            ref={repeatSheet}
            className="workout-sheet ws"
            role="dialog"
            aria-labelledby="ws-repeat-title"
          >
            <div className="workout-sheet-handle" />
            <header className="workout-sheet-header ws-head">
              <div>
                <h2 id="ws-repeat-title" className="workout-sheet-title">
                  Repetir entreno
                </h2>
              </div>
              <button
                type="button"
                className="workout-sheet-close"
                onClick={() => setRepeatOpen(false)}
                aria-label="Cerrar"
              >
                <X size={20} />
              </button>
            </header>
            <div className="workout-sheet-body">
              <ul className="ws-list">
                {repeatable.map((w: RecentWorkout) => (
                  <li key={w.id}>
                    <SessionRow
                      name={nameOf(w)}
                      detail={`${whenLabel(w.startedAt)} · ${loadText(sessionLoad(w.exercises, catalog))}`}
                      ids={idsOf(w)}
                      onClick={() => {
                        startFromHistory(w);
                        setRepeatOpen(false);
                      }}
                    />
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </>
      )}

      {startModalOpen && (
        <>
          <div
            className="workout-sheet-overlay"
            aria-hidden="true"
            onClick={() => setStartModalOpen(false)}
          />
          <div
            ref={startSheet}
            className="workout-sheet ws"
            role="dialog"
            aria-labelledby="ws-start-title"
          >
            <div className="workout-sheet-handle" />
            <header className="workout-sheet-header ws-head">
              <div>
                <h2 id="ws-start-title" className="workout-sheet-title">
                  Empezar entreno
                </h2>
              </div>
              <button
                type="button"
                className="workout-sheet-close"
                onClick={() => setStartModalOpen(false)}
                aria-label="Cerrar"
              >
                <X size={20} />
              </button>
            </header>
            <div className="workout-sheet-body">
              <button
                type="button"
                className="ws-empty"
                onClick={() => {
                  startEmpty();
                  setStartModalOpen(false);
                }}
              >
                <span className="ws-empty-icon" aria-hidden="true">
                  <Play size={18} />
                </span>
                <span className="ws-main">
                  <span className="ws-name">Entreno vacío</span>
                </span>
                <ArrowRight size={18} className="ws-go" aria-hidden="true" />
              </button>

              {templates?.length > 0 && (
                <section className="ws-section" aria-labelledby="ws-templates">
                  <h3 id="ws-templates" className="ws-label">
                    Plantillas <span>{templates.length}</span>
                  </h3>
                  <ul className="ws-list">
                    {templates.map((t: Template) => (
                      <li key={t.id}>
                        <SessionRow
                          name={t.name}
                          detail={`${t.exercises?.length || 0} ${t.exercises?.length === 1 ? 'ejercicio' : 'ejercicios'}`}
                          ids={idsOf(t)}
                          onClick={() => {
                            startFromTemplate(t, history);
                            setStartModalOpen(false);
                          }}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {history?.length > 0 && (
                <section className="ws-section" aria-labelledby="ws-recent">
                  <h3 id="ws-recent" className="ws-label">
                    Recientes
                  </h3>
                  <ul className="ws-list">
                    {history.slice(0, 3).map((w: RecentWorkout) => (
                      <li key={w.id}>
                        <SessionRow
                          name={nameOf(w)}
                          detail={`${whenLabel(w.startedAt)} · ${formatSessionLength(w.finishedAt - w.startedAt)}`}
                          ids={idsOf(w)}
                          onClick={() => {
                            startFromHistory(w);
                            setStartModalOpen(false);
                          }}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          </div>
        </>
      )}

      {!unavailable && (
        <div className="wk-grid">
          <div className="wk-main">
            {bodyCharts}

            {showPowerlifting && <PowerliftingCard />}

            {/* Two months of calendar, always in view: it sits below today's business anyway. */}
            <section className="card wk-panel wk-activity" aria-labelledby="wk-activity-title">
              <header className="wk-panel-head">
                <h3 id="wk-activity-title" className="wk-title">
                  Actividad
                </h3>
                <button type="button" className="wk-link" onClick={() => setMonthOpen(true)}>
                  Tu mes <ArrowRight size={14} aria-hidden />
                </button>
              </header>
              {activity}
            </section>
          </div>

          <aside className="card wk-panel wk-recent" aria-labelledby="wk-recent-title">
            <header className="wk-panel-head">
              <h3 id="wk-recent-title" className="wk-title">
                Recientes
              </h3>
              <button type="button" className="wk-link" onClick={() => setTab('history')}>
                Ver todo <ArrowRight size={14} aria-hidden />
              </button>
            </header>
            {history.length === 0 ? (
              <p className="wk-empty">Aquí verás tus entrenos.</p>
            ) : (
              <ul className="wk-recent-list">
                {history.slice(0, 6).map((w: RecentWorkout) => (
                  <li key={w.id}>
                    <button
                      type="button"
                      className="wk-recent-item"
                      onClick={() => {
                        setDetailId(w.id);
                        setTab('history');
                      }}
                    >
                      <ExerciseThumb src={catalog.get(w.exercises[0]?.exerciseId)?.gifUrl} />
                      <span className="wk-recent-name">
                        <strong>{nameOf(w)}</strong>
                        <small>
                          {whenLabel(w.startedAt)} ·{' '}
                          {formatSessionLength(w.finishedAt - w.startedAt)}
                        </small>
                      </span>
                      <span className="wk-recent-figs tabular-nums">
                        <strong>{loadText(sessionLoad(w.exercises, catalog))}</strong>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

export function EmptyCard({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="card" style={{ padding: '3rem 1.5rem', textAlign: 'center' }}>
      <p style={{ fontSize: '1.2rem', fontWeight: 600, color: 'var(--text-primary)' }}>{title}</p>
      {action && <div className="empty-card-action">{action}</div>}
    </div>
  );
}

export default Dashboard;
