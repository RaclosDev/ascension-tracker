import { programTitle } from '@/lib/coach/programTitle';
import { formatNumber } from '../../utils/formatNumber';
import { useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Check, Dumbbell, Footprints, MessageSquare, Plus, Scale, Utensils } from 'lucide-react';
import toast from 'react-hot-toast';
import { format } from 'date-fns';
import { useWeightDoubt } from '../../hooks/use-weight-doubt';
import { parseSafeWeight, WEIGHT_RANGE } from '../../utils/weightHelper';
import { useMyCoaches, type MyCoach } from '../../lib/coach/api';
import { HomeWeightWait } from './HomeOverviewSkeleton';
import { useCoachNotice, useStepGoalToday, useWorkoutToday } from './coachToday';
import { shownDiff } from '../../utils/trackingHelpers';
import { showDecimal } from '../../utils/decimalText';
import { isOverTarget } from '../../utils/nutritionHelpers';
import type { WeightEntry } from '../../types/api';
import { writeDay } from '../../lib/bodyWrites';
import { useTodayFood } from '../../hooks/use-today-food';
import '../../styles/athlete-workout.css';
import '../../styles/athlete-overview.css';

export interface HomeOverviewProps {
  todayDateStr: string;
  todayWeight?: number;
  previousWeight?: number;
  currentWeight: number;
  weights: WeightEntry[];
  start: number;
  goal: number;
  /** The goal the athlete set, when `goal` is the coach's. */
  ownGoal?: number;
  /** The weigh-ins are not here: their cards wait or say it, and the rest of the day is shown. */
  missing?: 'loading' | 'failed' | null;
  retry?: () => void;
  retrying?: boolean;
  arrival: string;
  ratePicker: ReactNode;
  weeklyAverage?: number;
  streak: number;
  showNutrition: boolean;
  chart: ReactNode;
}

const LETTERS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

function useWeighIn({ todayDateStr, todayWeight, currentWeight, weights }: HomeOverviewProps) {
  const queryClient = useQueryClient();
  const [draft, writeDraft] = useState<string | null>(null);
  const { doubt, clear, passes } = useWeightDoubt();
  const setDraft = (text: string | null) => {
    clear();
    writeDraft(text);
  };
  const submit = () => {
    const val = parseSafeWeight(draft ?? '');
    if (val === null) {
      toast.error(WEIGHT_RANGE);
      return;
    }
    if (!passes(val, todayDateStr, weights)) return;
    setDraft(null);
    writeDay(
      queryClient,
      todayDateStr,
      { weight: todayWeight ?? null, steps: null },
      { weight: val, steps: null },
      `Peso: ${formatNumber(val, 2)} kg`,
    );
  };
  return {
    editing: draft !== null,
    draft: draft ?? '',
    doubt,
    setDraft,
    open: () => setDraft(weights.length ? showDecimal(todayWeight ?? currentWeight) : ''),
    cancel: () => setDraft(null),
    submit,
    label: todayWeight === undefined ? 'Registrar' : 'Actualizar',
  };
}
type WeighIn = ReturnType<typeof useWeighIn>;

function WeightInput({ w }: { w: WeighIn }) {
  return (
    <input
      autoFocus
      type="text"
      inputMode="decimal"
      aria-label="Peso de hoy en kilogramos"
      className="tabular-nums"
      value={w.draft}
      onChange={(e) => w.setDraft(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') w.submit();
        if (e.key === 'Escape') w.cancel();
      }}
    />
  );
}

/** The weight as the big figure; it turns into its own field while editing. */
function WeightFigure({ w, value }: { w: WeighIn; value: number | undefined }) {
  return (
    <p className={`wk-count${w.editing ? ' hv-edit' : ''}`}>
      {w.editing ? <WeightInput w={w} /> : value === undefined ? '—' : formatNumber(value, 1)}
      <span>kg</span>
    </p>
  );
}

/** A figure far from the last one takes the place of the line under it, so nothing moves. */
function WeightDoubt({ w, children }: { w: WeighIn; children: ReactNode }) {
  return w.doubt ? (
    <p role="alert" className="hv-doubt">
      {w.doubt}
    </p>
  ) : (
    children
  );
}

function WeighButtons({ w }: { w: WeighIn }) {
  return w.editing ? (
    <>
      <button type="button" className="btn btn-secondary" onClick={w.cancel}>
        Cancelar
      </button>
      <button type="button" className="btn btn-primary" onClick={w.submit}>
        {w.doubt ? 'Guardar igual' : 'Guardar'}
      </button>
    </>
  ) : (
    <button type="button" className="btn btn-primary" onClick={w.open}>
      {w.label}
    </button>
  );
}

function vsPrevious({ todayWeight, previousWeight }: HomeOverviewProps) {
  if (todayWeight === undefined) return null;
  if (previousWeight === undefined) return 'Tu primer registro';
  const d = shownDiff(todayWeight, previousWeight);
  if (d === 0) return 'Igual que el anterior';
  return `${d < 0 ? '−' : '+'}${formatNumber(Math.abs(d), 1)} kg`;
}

/** Monday to Sunday of this week, marking the days with a weigh-in. */
function WeekRow({ weights, todayDateStr }: HomeOverviewProps) {
  const today = new Date(todayDateStr + 'T00:00:00');
  const monday = new Date(today);
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  const logged = new Map(weights.map((w) => [w.date, w.weight]));
  return (
    <ol className="wk-days wk-days-figures" aria-label="Días con peso registrado esta semana">
      {LETTERS.map((letter, i) => {
        const day = new Date(monday);
        day.setDate(monday.getDate() + i);
        const iso = format(day, 'yyyy-MM-dd');
        return (
          <li
            key={iso}
            data-done={logged.has(iso) || undefined}
            data-today={iso === todayDateStr || undefined}
          >
            {letter}
            <small className="tabular-nums">
              {logged.has(iso) ? formatNumber(logged.get(iso) ?? 0, 1) : '–'}
            </small>
          </li>
        );
      })}
    </ol>
  );
}

function goalPct({ start, goal, currentWeight }: HomeOverviewProps) {
  const total = goal - start;
  return total === 0 ? 100 : Math.max(0, Math.min(100, ((currentWeight - start) / total) * 100));
}

function GoalRule(p: HomeOverviewProps) {
  const { start, goal } = p;
  const pct = goalPct(p);
  return (
    <>
      <div
        className="goal-track-rule"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct)}
        aria-label="Progreso hacia la meta"
      >
        <span className="goal-track-fill" style={{ width: `${pct}%` }} />
        <span className="goal-track-now" style={{ left: `${pct}%` }} />
      </div>
      <div className="goal-track-ends tabular-nums">
        <span>{formatNumber(start, 1)} kg</span>
        <span>{formatNumber(goal, 1)} kg</span>
      </div>
    </>
  );
}

function useToday(showNutrition: boolean) {
  const { plan, name, done, action, go, unknown, retry } = useWorkoutToday();
  const food = useTodayFood(showNutrition);
  const workout = {
    title: done ? 'Hecho' : (name ?? (unknown ? '—' : 'Libre')),
    detail: done
      ? (name ?? '')
      : unknown
        ? 'No se ha podido cargar'
        : plan
          ? programTitle(plan.programName)
          : 'Sin sesión programada',
    action,
    go,
    retry: unknown ? retry : undefined,
  };
  return { food, workout };
}

/** Los pasos de hoy frente a los que pide el entrenador; sin objetivo no sale. */
function StepsGoalRow() {
  const steps = useStepGoalToday();
  if (!steps) return null;
  return (
    <li>
      <Footprints size={18} aria-hidden="true" />
      <div className="hv-row-main">
        <span className="hv-row-label">Pasos</span>
        <span className="hv-row-figure tabular-nums">
          {steps.done === null ? '—' : formatNumber(steps.done)}
          <small> de {formatNumber(steps.goal)}</small>
        </span>
      </div>
      <Link to="/tracking" className="btn btn-secondary">
        Anotar
      </Link>
    </li>
  );
}

/** Lo que espera del atleta su entrenador: el seguimiento por rellenar o una respuesta por leer. */
function CoachNoticeRow({ link }: { link: MyCoach }) {
  const notice = useCoachNotice(link);
  if (!notice) return null;
  return (
    <li>
      <MessageSquare size={18} aria-hidden="true" />
      <div className="hv-row-main">
        <span className="hv-row-label">{notice.title}</span>
        <span className="hv-row-note">{notice.detail}</span>
      </div>
      <Link to={notice.to} onClick={notice.go} className="btn btn-secondary">
        {notice.action}
      </Link>
    </li>
  );
}

/** Today as rows: the figure on the left, the action on the right. */
function TodayRows({ p, w }: { p: HomeOverviewProps; w?: WeighIn }) {
  const coaches = useMyCoaches().data ?? [];
  const { food, workout } = useToday(p.showNutrition);
  const pct = food && food.target > 0 ? Math.min(100, (food.eaten / food.target) * 100) : 0;
  return (
    <ul className="hv-rows">
      {w && (
        <li>
          <Scale size={18} aria-hidden="true" />
          <div className="hv-row-main">
            <span className="hv-row-label">Peso</span>
            <span className={`hv-row-figure tabular-nums${w.editing ? ' hv-edit' : ''}`}>
              {w.editing ? (
                <WeightInput w={w} />
              ) : (
                formatNumber(p.todayWeight ?? p.currentWeight, 1)
              )}
              <small>kg</small>
            </span>
            <WeightDoubt w={w}>
              <span className="hv-row-note">{vsPrevious(p)}</span>
            </WeightDoubt>
          </div>
          <div className="hv-row-actions">
            <WeighButtons w={w} />
          </div>
        </li>
      )}
      {p.showNutrition && (
        <li>
          <Utensils size={18} aria-hidden="true" />
          <div className="hv-row-main">
            <span className="hv-row-label">Comidas</span>
            <span className="hv-row-figure tabular-nums">
              {food ? formatNumber(food.eaten) : '—'}
              <small>
                {food && food.target > 0 ? ` de ${formatNumber(food.target)} kcal` : ' kcal'}
              </small>
            </span>
            {food && food.target > 0 && (
              <span
                className="hv-bar"
                data-over={isOverTarget(food.eaten, food.target) || undefined}
                aria-hidden="true"
              >
                <span style={{ width: `${pct}%` }} />
              </span>
            )}
          </div>
          <Link to="/nutrition" className="btn btn-secondary">
            Anotar
          </Link>
        </li>
      )}
      <li>
        <Dumbbell size={18} aria-hidden="true" />
        <div className="hv-row-main">
          <span className="hv-row-label">Entreno</span>
          <span className="hv-row-figure">{workout.title}</span>
          <span className="hv-row-note">{workout.detail}</span>
        </div>
        {workout.retry ? (
          <button type="button" className="btn btn-secondary" onClick={workout.retry}>
            Reintentar
          </button>
        ) : (
          <Link to="/workout" className="btn btn-secondary" onClick={workout.go}>
            {workout.action}
          </Link>
        )}
      </li>
      <StepsGoalRow />
      {coaches.map((link) => (
        <CoachNoticeRow key={link.linkId} link={link} />
      ))}
    </ul>
  );
}

function ChartPanel({ p }: { p: HomeOverviewProps }) {
  return (
    <section className="card wk-panel hv-chart" aria-label="Evolución del peso">
      {p.chart}
    </section>
  );
}

/** El año sobra si es este. */
const shortDate = (arrival: string) =>
  arrival.endsWith(` ${new Date().getFullYear()}`) ? arrival.replace(/ \d{4}$/, '') : arrival;
const kg = (v: number) => `${formatNumber(v, 1)} kg`;

/** The goal weight the coach agreed, when it is not the one the athlete set for themselves. */
function CoachGoal({ own }: { own?: number }) {
  const coaches = useMyCoaches().data;
  const coach = Array.isArray(coaches)
    ? coaches.find((c) => c.setup?.goalWeight != null)
    : undefined;
  const agreed = coach?.setup?.goalWeight;
  if (agreed == null || own == null || Math.abs(agreed - own) < 0.05) return null;
  return (
    <p className="hv-coach-goal">
      {coach?.coach.name || 'Tu entrenador'} ha fijado <strong>{kg(agreed)}</strong> como objetivo
      contigo.
    </p>
  );
}

/** How much of the way is done, what is left and when it would end. */
function GoalSentence(p: HomeOverviewProps) {
  // Lo que falta en la dirección de la meta: pasarla también es haber llegado.
  const left = (p.goal - p.currentWeight) * (p.goal < p.start ? -1 : 1);
  if (left < 0.05) return <p className="hv-sentence">Meta alcanzada</p>;
  return (
    <p className="hv-sentence">
      {/* The share done lives here, not under the bar, where the marker would land on it. */}
      <b className="tabular-nums">{Math.round(goalPct(p))} %</b> · faltan{' '}
      <b className="tabular-nums">{kg(left)}</b>
      {p.arrival && (
        <>
          {' '}
          · <b>{shortDate(p.arrival)}</b>
        </>
      )}
    </p>
  );
}

/** Home: one figure, one action, the goal in a sentence. */
export function HomeOverview(p: HomeOverviewProps) {
  const w = useWeighIn(p);
  const moved = shownDiff(p.currentWeight, p.start);
  const gaining = p.goal > p.start;
  const versus = vsPrevious(p);
  // Before weighing in, the figure is the one of another day.
  const weightTitle =
    p.todayWeight === undefined && p.weights.length > 0 ? 'Último peso' : 'Peso de hoy';
  const today = (
    <section className="card wk-panel wk-recent" aria-labelledby="hv-today-a">
      <header className="wk-panel-head">
        <h3 id="hv-today-a" className="wk-title">
          Hoy
        </h3>
      </header>
      <TodayRows p={p} />
    </section>
  );
  if (p.missing)
    return (
      <div className="wk hv-focus">
        <HomeWeightWait failed={p.missing === 'failed'} retry={p.retry} retrying={p.retrying}>
          {today}
        </HomeWeightWait>
      </div>
    );
  return (
    <div className="wk hv-focus">
      <section className="card wk-hero hv-today" aria-label={weightTitle}>
        <div className="hv-focus-head">
          <h2 className="wk-eyebrow">{weightTitle}</h2>
          {p.todayWeight === undefined ? (
            <button
              type="button"
              className="hv-chip hv-chip-action"
              data-tone="accent"
              onClick={w.open}
              disabled={w.editing}
            >
              <Plus size={16} aria-hidden="true" />
              Registrar peso
            </button>
          ) : (
            <button
              type="button"
              className="hv-chip hv-chip-action"
              data-tone="good"
              aria-label="Pesado hoy, actualizar peso"
              onClick={w.open}
              disabled={w.editing}
            >
              <Check size={16} aria-hidden="true" />
              Pesado hoy
            </button>
          )}
        </div>
        {/* Never weighed, `currentWeight` is the one typed at sign-up: not a weigh-in. */}
        <WeightFigure
          w={w}
          value={p.todayWeight ?? (p.weights.length ? p.currentWeight : undefined)}
        />
        <WeightDoubt w={w}>
          <p className="wk-compare">
            {versus}
            {p.weeklyAverage ? (
              <>
                {versus ? ' · media semanal' : 'Media semanal'}{' '}
                <b className="tabular-nums">{kg(p.weeklyAverage)}</b>
              </>
            ) : null}
          </p>
        </WeightDoubt>
        {w.editing && (
          <div className="hv-focus-action">
            <WeighButtons w={w} />
          </div>
        )}
        <WeekRow {...p} />
      </section>
      <section className="card wk-panel hv-goal" aria-labelledby="hv-goal-a">
        <header className="wk-panel-head">
          <h3 id="hv-goal-a" className="wk-title">
            Meta
          </h3>
          <span className="wk-note hv-pace">Proyectado a {p.ratePicker}</span>
        </header>
        <GoalRule {...p} />
        <GoalSentence {...p} />
        <CoachGoal own={p.ownGoal} />
      </section>
      <dl className="hv-tiles">
        <div>
          <dt>
            {moved === 0 ? (gaining ? 'Ganado' : 'Perdido') : moved > 0 ? 'Ganado' : 'Perdido'}
          </dt>
          <dd className="tabular-nums">
            {formatNumber(Math.abs(moved), 1)}
            <small>kg</small>
          </dd>
        </div>
        <div>
          <dt>Racha</dt>
          <dd className="tabular-nums">
            {p.streak}
            <small>{p.streak === 1 ? 'día' : 'días'}</small>
          </dd>
        </div>
      </dl>
      {today}
      <ChartPanel p={p} />
    </div>
  );
}
