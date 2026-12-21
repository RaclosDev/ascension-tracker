import { toPrescribedDay, useTodayPlans } from '@/lib/coach/today';
import { useBackCloses } from '@/hooks/use-back-closes';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { addDays, format, isToday, isYesterday, startOfWeek } from 'date-fns';
import { es } from 'date-fns/locale';
import { ArrowRight, Play, Repeat2, X } from 'lucide-react';
import { ActivityHeatmap } from '@/components/workout/heatmap';
import { MuscleRecovery } from '@/components/workout/muscle-recovery';
import { BodyHeatmap } from '@/components/workout/body-heatmap';
import { useExerciseMap } from '@/lib/workout/use-exercise-map';
import { useLocalToday } from '@/hooks/use-local-today';
import { QueryErrorNotice } from '@/components/QueryErrorNotice';
import { completedSets, formatSessionLength, formatKg, sessionVolume } from '@/lib/workout/format';
import type { Template, RecentWorkout } from '@/lib/workout/types';
import { useWorkoutStore } from '@/lib/workout/store';
import {
  isUnavailable,
  useRecentWorkouts,
  useWorkoutTemplates,
  useCustomExercises,
} from '@/lib/workout/api';
import { WorkoutHomeSkeleton } from '@/components/workout/skeletons/WorkoutPageSkeleton';
import { PowerliftingCard } from '@/components/workout/PowerliftingCard';
import { useMyCoaches } from '@/lib/coach/api';
import { useRetryingImport } from '@/hooks/use-retrying-import';
import '@/styles/workout-sheets.css';

// Outside the precache like the coach pages: it needs the network. Offline it renders nothing, and
// it comes back by itself when the network does (a `lazy` import would stay failed until a reload).
const loadTodayProgramCard = () =>
  import('@/components/workout/TodayProgramCard').then((m) => m.TodayProgramCard);

function TodayProgramSlot({
  exerciseName,
  showStart,
}: {
  exerciseName: (id: string) => string;
  showStart: boolean;
}) {
  const Card = useRetryingImport(loadTodayProgramCard);
  return Card ? <Card exerciseName={exerciseName} showStart={showStart} /> : null;
}

const DAY_LETTERS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

const exerciseCount = (n: number) => `${n} ${n === 1 ? 'ejercicio' : 'ejercicios'}`;

/** «Hoy», «Ayer» o «Lun 17»: lo justo para situar una sesión reciente. */
function whenLabel(ts: number) {
  if (isToday(ts)) return 'Hoy';
  if (isYesterday(ts)) return 'Ayer';
  const label = format(ts, 'EEE d', { locale: es });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** Los tres primeros ejercicios de una sesión, para reconocerla sin abrirla. */
function exerciseLine(
  exercises: { exerciseId: string }[] | undefined,
  name: (id: string) => string | undefined,
) {
  const names = (exercises ?? []).map((e) => name(e.exerciseId)).filter((n): n is string => !!n);
  const rest = names.length - 3;
  return names.slice(0, 3).join(' · ') + (rest > 0 ? ` +${rest}` : '');
}

/** Una fila de las hojas de empezar y repetir: cuándo, qué y una cifra. */
function SessionRow({
  when,
  name,
  detail,
  figure,
  note,
  onClick,
}: {
  when?: string;
  name: string;
  detail: string;
  figure: string;
  note: string;
  onClick: () => void;
}) {
  return (
    <button type="button" className={when ? 'ws-row' : 'ws-row ws-row-plain'} onClick={onClick}>
      {when && <span className="ws-when">{when}</span>}
      <span className="ws-main">
        <span className="ws-name">{name}</span>
        {detail && <span className="ws-detail">{detail}</span>}
      </span>
      <span className="ws-aside">
        <span className="ws-figure">{figure}</span>
        <span className="ws-note">{note}</span>
      </span>
      <ArrowRight size={16} className="ws-go" aria-hidden="true" />
    </button>
  );
}

/** Lo hecho esta semana (de lunes a hoy) frente a la anterior. */
function useWeek(history: RecentWorkout[]) {
  // The app left open from Sunday to Monday starts the new week by itself.
  const today = useLocalToday();
  return useMemo(() => {
    const start = startOfWeek(new Date(`${today}T12:00:00`), { weekStartsOn: 1 }).getTime();
    const prevStart = addDays(start, -7).getTime();
    const week = history.filter((w) => w.finishedAt >= start);
    const prev = history.filter((w) => w.finishedAt >= prevStart && w.finishedAt < start);
    const days = DAY_LETTERS.map((letter, i) => {
      const from = addDays(start, i).getTime();
      const to = addDays(start, i + 1).getTime();
      // El más reciente del día: el historial va de nuevo a antiguo.
      const last = week.find((w) => w.finishedAt >= from && w.finishedAt < to);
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

function compareLabel(count: number, prev: number) {
  if (prev === 0) {
    return count > 0 ? 'La semana pasada no entrenaste' : 'Aún sin entrenos esta semana';
  }
  const diff = count - prev;
  if (diff === 0) return `Igual que la semana pasada (${prev})`;
  // Mid-week «menos» reads as a telling-off: it says how far along the week is instead.
  if (diff < 0) return `Semana pasada: ${prev}`;
  return `${diff} más que la semana pasada (${prev})`;
}

const NO_WORKOUTS: RecentWorkout[] = [];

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
  const { data: templates = [] } = useWorkoutTemplates();
  const { data: customData } = useCustomExercises();
  const customExercises = useMemo(() => customData ?? [], [customData]);

  const startEmpty = useWorkoutStore((s) => s.startEmpty);
  const startFromTemplate = useWorkoutStore((s) => s.startFromTemplate);
  const startFromHistory = useWorkoutStore((s) => s.startFromHistory);
  const setTab = useWorkoutStore((s) => s.setTab);
  const setDetailId = useWorkoutStore((s) => s.setDetailId);
  const active = useWorkoutStore((s) => s.active);
  const catalog = useExerciseMap();
  const exerciseName = (id: string) => catalog.get(id)?.name;
  const week = useWeek(history);

  const [startModalOpen, setStartModalOpen] = useState(false);
  // With the coach's session waiting today, that is the button that leads; this one starts a free one.
  const todayPlans = useTodayPlans().data;
  const coachDay = Array.isArray(todayPlans)
    ? todayPlans.find((plan) => plan.phase === 'ACTIVE' && !!plan.day && !plan.completedWorkoutId)
        ?.day
    : undefined;
  const startFromProgramDay = useWorkoutStore((s) => s.startFromProgramDay);
  const [repeatOpen, setRepeatOpen] = useState(false);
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
  }, [startModalOpen, repeatOpen]);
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

  if (recent.isLoading) return <WorkoutHomeSkeleton />;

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
              {!unavailable && (
                <p className="wk-compare">{compareLabel(week.count, week.prevCount)}</p>
              )}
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
                {active ? 'Continuar' : coachDay ? 'Entreno pautado' : 'Empezar'}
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
                      <span className="sr-only">{dayName}: sin entreno</span>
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
            <dd className="tabular-nums">{unavailable ? '—' : formatKg(week.volume)}</dd>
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
        <TodayProgramSlot
          exerciseName={(id) => catalog.get(id)?.name ?? id}
          showStart={!coachDay}
        />
      )}

      {repeatOpen && (
        <>
          <div
            className="workout-sheet-overlay"
            aria-hidden="true"
            onClick={() => setRepeatOpen(false)}
          />
          <div className="workout-sheet ws" role="dialog" aria-labelledby="ws-repeat-title">
            <div className="workout-sheet-handle" />
            <header className="workout-sheet-header ws-head">
              <div>
                <p className="ws-eyebrow">Mismos ejercicios y series</p>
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
                {history.slice(0, 10).map((w: RecentWorkout) => (
                  <li key={w.id}>
                    <SessionRow
                      when={whenLabel(w.finishedAt)}
                      name={w.name}
                      detail={exerciseLine(w.exercises, exerciseName)}
                      figure={formatKg(sessionVolume(w.exercises))}
                      note={exerciseCount(w.exercises?.length || 0)}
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
          <div className="workout-sheet ws" role="dialog" aria-labelledby="ws-start-title">
            <div className="workout-sheet-handle" />
            <header className="workout-sheet-header ws-head">
              <div>
                <p className="ws-eyebrow">Nuevo entreno</p>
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
                  <span className="ws-detail">Añades los ejercicios sobre la marcha</span>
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
                          detail={exerciseLine(t.exercises, exerciseName)}
                          figure={`${t.exercises?.length || 0}`}
                          note={t.exercises?.length === 1 ? 'ejercicio' : 'ejercicios'}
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
                    Repetir uno reciente
                  </h3>
                  <ul className="ws-list">
                    {history.slice(0, 3).map((w: RecentWorkout) => (
                      <li key={w.id}>
                        <SessionRow
                          when={whenLabel(w.finishedAt)}
                          name={w.name}
                          detail={exerciseLine(w.exercises, exerciseName)}
                          figure={formatSessionLength(w.finishedAt - w.startedAt)}
                          note={exerciseCount(w.exercises?.length || 0)}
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
                <span className="wk-note">Volumen por día, dos meses</span>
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
              <p className="wk-empty">
                Todavía no hay sesiones. Empieza un entrenamiento vacío o usa una plantilla.
              </p>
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
                      <span className="wk-recent-when">{whenLabel(w.finishedAt)}</span>
                      <span className="wk-recent-name">
                        <strong>{w.name}</strong>
                        <small>
                          {w.exercises
                            .slice(0, 3)
                            .map((e) => catalog.get(e.exerciseId)?.name ?? 'Ejercicio')
                            .join(' · ')}
                          {w.exercises.length > 3 ? ` · +${w.exercises.length - 3}` : ''}
                        </small>
                      </span>
                      <span className="wk-recent-figs tabular-nums">
                        <strong>{formatKg(sessionVolume(w.exercises))}</strong>
                        <small>{formatSessionLength(w.finishedAt - w.startedAt)}</small>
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

export function EmptyCard({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="card" style={{ padding: '3rem 1.5rem', textAlign: 'center' }}>
      <p style={{ fontSize: '1.2rem', fontWeight: 600, color: 'var(--text-primary)' }}>{title}</p>
      <p
        style={{
          margin: '0.5rem auto 0',
          maxWidth: '400px',
          fontSize: '0.9rem',
          color: 'var(--text-secondary)',
          lineHeight: 1.5,
        }}
      >
        {body}
      </p>
      {action && <div className="empty-card-action">{action}</div>}
    </div>
  );
}

export default Dashboard;
