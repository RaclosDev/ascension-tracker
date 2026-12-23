import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronRight, Footprints, MessageSquare, Play, Plus, Utensils } from 'lucide-react';
import { formatNumber } from '@/utils/formatNumber';
import { isOverTarget } from '@/utils/nutritionHelpers';
import { useMyCoaches, type MyCoach } from '../../lib/coach/api';
import { useCoachNotice, useStepGoalToday, useWorkoutToday } from './coachToday';
import { useTodayFood } from '../../hooks/use-today-food';
import { ExerciseThumbs } from '../workout/ExerciseThumbs';

interface Props {
  showNutrition: boolean;
}

/** The session of the day leads: its name, its exercises in pictures and one button. */
function WorkoutToday() {
  const { name, exerciseIds, done, editing, action, go, unknown, retry } = useWorkoutToday();
  return (
    <div className="card today-session">
      <header>
        <div className="min-w-0">
          <h3 className="today-session-name">
            {name ?? (unknown ? 'Entreno de hoy' : 'Entreno libre')}
          </h3>
          <p className="today-session-size">
            {editing
              ? `Entreno del ${format(editing, "d 'de' MMMM", { locale: es })}`
              : name
                ? `${exerciseIds.length} ${exerciseIds.length === 1 ? 'ejercicio' : 'ejercicios'}`
                : unknown
                  ? 'No se ha podido cargar'
                  : 'Hoy no hay sesión'}
          </p>
        </div>
        {unknown && (
          <button type="button" className="btn btn-secondary today-retry" onClick={retry}>
            Reintentar
          </button>
        )}
        {done && (
          <span className="today-done">
            <Check size={14} strokeWidth={3} aria-hidden="true" /> Hecho
          </span>
        )}
      </header>
      {exerciseIds.length > 0 && <ExerciseThumbs ids={exerciseIds} />}
      <Link
        to="/workout"
        className={`btn ${done ? 'btn-secondary' : 'btn-primary'} today-session-go`}
        onClick={go}
      >
        {!done && <Play size={16} fill="currentColor" aria-hidden="true" />}
        {action}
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
  add,
  to,
}: {
  icon: ReactNode;
  label: string;
  /** Nothing yet today: the tile reads 0 and asks for it with a «+». */
  figure: string | null;
  unit: string;
  share?: number;
  /** Past a limit, not past a goal. */
  over?: boolean;
  /** Logged many times a day: the «+» stays after the first. */
  add?: boolean;
  to: string;
}) {
  const body = (
    <>
      <span className="today-tile-head">
        {icon}
        {label}
        {(add || figure === null) && (
          <Plus className="today-tile-add" size={20} strokeWidth={2.25} aria-label="Anotar" />
        )}
      </span>
      <span className="today-tile-figure">{figure ?? '0'}</span>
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
      <Link to={to} className="card today-tile">
        {body}
      </Link>
    </li>
  );
}

function NutritionTile() {
  const data = useTodayFood();
  const target = data?.target ?? 0;
  return (
    <Tile
      icon={<Utensils size={16} aria-hidden="true" />}
      label="Comidas"
      figure={!data ? '—' : data.eaten ? formatNumber(data.eaten) : null}
      unit={target > 0 ? `de ${formatNumber(target)} kcal` : 'kcal'}
      share={target > 0 ? (data?.eaten ?? 0) / target : undefined}
      over={isOverTarget(data?.eaten ?? 0, target)}
      add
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
      figure={steps.done === null ? '—' : steps.done ? formatNumber(steps.done) : null}
      unit={`de ${formatNumber(steps.goal)}`}
      share={(steps.done ?? 0) / steps.goal}
      to="/tracking"
    />
  );
}

function CoachRow({ link }: { link: MyCoach }) {
  const notice = useCoachNotice(link);
  if (!notice) return null;
  return (
    <Link to={notice.to} onClick={notice.go} className="card today-notice">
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
export function TodayCard({ showNutrition }: Props) {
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
      </ul>
    </section>
  );
}
