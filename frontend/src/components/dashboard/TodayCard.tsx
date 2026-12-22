import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Check,
  ChevronRight,
  Footprints,
  MessageSquare,
  Play,
  Plus,
  Scale,
  Utensils,
} from 'lucide-react';
import { formatNumber } from '@/utils/formatNumber';
import { useTodayPlans } from '../../lib/coach/today';
import { useLocalToday } from '../../hooks/use-local-today';
import { useMyCoaches, type MyCoach } from '../../lib/coach/api';
import { openWorkout, useCoachNotice, useStepGoalToday } from './coachToday';
import { todayNutritionQuery } from '../../lib/queries';
import { ExerciseThumbs } from '../workout/ExerciseThumbs';

interface Props {
  showNutrition: boolean;
  /** Today's weigh-in when the person tracks their weight: null when not yet weighed. */
  weight?: { today: number | null } | null;
}

/** The session of the day leads: its name, its exercises in pictures and one button. */
function WorkoutToday() {
  const { data: plans } = useTodayPlans();
  const active = plans?.find((p) => p.phase === 'ACTIVE' && p.day);
  const done = !!active?.completedWorkoutId;
  const exercises = active?.day?.exercises ?? [];
  return (
    <div className="card today-session">
      <header>
        <div className="min-w-0">
          <h3 className="today-session-name">{active?.day?.name ?? 'Entreno libre'}</h3>
          <p className="today-session-size">
            {exercises.length
              ? `${exercises.length} ${exercises.length === 1 ? 'ejercicio' : 'ejercicios'}`
              : 'Hoy no hay sesión'}
          </p>
        </div>
        {done && (
          <span className="today-done">
            <Check size={14} strokeWidth={3} aria-hidden="true" /> Hecho
          </span>
        )}
      </header>
      {exercises.length > 0 && <ExerciseThumbs ids={exercises.map((e) => e.exerciseId)} />}
      <Link
        to="/workout"
        className={`btn ${done ? 'btn-secondary' : 'btn-primary'} today-session-go`}
        onClick={() => active?.completedWorkoutId && openWorkout(active.completedWorkoutId)}
      >
        {!done && <Play size={16} fill="currentColor" aria-hidden="true" />}
        {done ? 'Ver entreno' : active?.day ? 'Empezar' : 'Entrenar'}
      </Link>
    </div>
  );
}

/** One figure of the day: tapping it anywhere takes you to where it is logged. */
function Tile({
  icon,
  label,
  figure,
  unit,
  share,
  over,
  to,
}: {
  icon: ReactNode;
  label: string;
  /** Nothing yet today: the tile asks for it with a «+» instead of a dash. */
  figure: string | null;
  unit: string;
  share?: number;
  /** Past a limit, not past a goal. */
  over?: boolean;
  to: string | (() => void);
}) {
  const body = (
    <>
      <span className="today-tile-head">
        {icon}
        {label}
      </span>
      <span className="today-tile-figure">
        {figure ?? <Plus size={24} strokeWidth={2.5} aria-label="Anotar" />}
      </span>
      <span className="today-tile-unit">{unit}</span>
      {share !== undefined && (
        <span className="today-tile-bar" data-over={over || undefined} aria-hidden="true">
          <span style={{ width: `${Math.min(100, share * 100)}%` }} />
        </span>
      )}
    </>
  );
  return (
    <li>
      {typeof to === 'string' ? (
        <Link to={to} className="card today-tile">
          {body}
        </Link>
      ) : (
        <button type="button" className="card today-tile" onClick={to}>
          {body}
        </button>
      )}
    </li>
  );
}

function NutritionTile() {
  const { data } = useQuery(todayNutritionQuery(useLocalToday()));
  const target = data?.target ?? 0;
  return (
    <Tile
      icon={<Utensils size={16} aria-hidden="true" />}
      label="Comidas"
      figure={data?.eaten ? formatNumber(data.eaten) : null}
      unit={target > 0 ? `de ${formatNumber(target)} kcal` : 'kcal'}
      share={target > 0 ? (data?.eaten ?? 0) / target : undefined}
      over={target > 0 && (data?.eaten ?? 0) > target * 1.05}
      to="/nutrition"
    />
  );
}

/** Today's steps against the goal a coach set; nothing when nobody asked for steps. */
function StepsTile() {
  const steps = useStepGoalToday();
  if (!steps) return null;
  return (
    <Tile
      icon={<Footprints size={16} aria-hidden="true" />}
      label="Pasos"
      figure={steps.done ? formatNumber(steps.done) : null}
      unit={`de ${formatNumber(steps.goal)}`}
      share={steps.done / steps.goal}
      to="/tracking"
    />
  );
}

/** The weigh-in first thing in the morning: it takes you to the weight field on this page. */
function WeightTile({ today }: { today: number | null }) {
  return (
    <Tile
      icon={<Scale size={16} aria-hidden="true" />}
      label="Peso"
      figure={today != null ? formatNumber(today, 1) : null}
      unit="kg"
      to={() => {
        const field = document.getElementById('peso-hoy');
        field?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        field?.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true });
      }}
    />
  );
}

function CoachRow({ link }: { link: MyCoach }) {
  const notice = useCoachNotice(link);
  if (!notice) return null;
  return (
    <Link to={notice.to} className="card today-notice">
      <span className="today-notice-icon">
        <MessageSquare size={18} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <strong>{notice.title}</strong>
        <small>{notice.detail}</small>
      </span>
      <ChevronRight size={18} aria-hidden="true" />
    </Link>
  );
}

/** What is planned for today: the session, the figures to log and, with a coach, the seguimiento. */
export function TodayCard({ showNutrition, weight }: Props) {
  const { data: coaches = [] } = useMyCoaches();
  return (
    <section aria-labelledby="today-card-title" className="today-card">
      <h2 id="today-card-title" className="sr-only">
        Hoy
      </h2>
      {coaches.map((link) => (
        <CoachRow key={link.linkId} link={link} />
      ))}
      <WorkoutToday />
      <ul className="today-tiles">
        {showNutrition && <NutritionTile />}
        <StepsTile />
        {weight && <WeightTile today={weight.today} />}
      </ul>
    </section>
  );
}
