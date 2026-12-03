import { formatNumber } from '@/utils/formatNumber';
import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Dumbbell, Footprints, MessageSquare, Scale, Utensils } from 'lucide-react';
import api from '../../api/client';
import { useTodayPlans } from '../../lib/coach/today';
import { useLocalToday } from '../../hooks/use-local-today';
import { personName, useMyCoaches, type MyCoach } from '../../lib/coach/api';
import { useMyCheckin } from '../../lib/coach/checkins';
import type { FoodLog, Macros } from '../../types/api';
import { useCalendarEntries } from '../../hooks/useCalendarEntries';

interface Props {
  showNutrition: boolean;
  /** Today's weigh-in when the person tracks their weight: null when not yet weighed. */
  weight?: { today: number | null } | null;
}

function Row({
  icon,
  title,
  detail,
  to,
  action,
}: {
  icon: ReactNode;
  title: string;
  detail?: string;
  to: string | (() => void);
  action: string;
}) {
  return (
    <li className="today-row flex items-center gap-3 py-3">
      <span className="shrink-0" style={{ color: 'var(--text-secondary)' }} aria-hidden="true">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p
          className="m-0 text-sm font-semibold leading-snug"
          style={{ color: 'var(--text-primary)' }}
        >
          {title}
        </p>
        {detail && (
          <p className="m-0 truncate text-xs" style={{ color: 'var(--text-secondary)' }}>
            {detail}
          </p>
        )}
      </div>
      {typeof to === 'string' ? (
        <Link to={to} className="btn btn-secondary btn-sm min-h-11 shrink-0 px-3 text-xs">
          {action}
        </Link>
      ) : (
        <button
          type="button"
          className="btn btn-secondary btn-sm min-h-11 shrink-0 px-3 text-xs"
          onClick={to}
        >
          {action}
        </button>
      )}
    </li>
  );
}

function WorkoutRow() {
  const { data: plans } = useTodayPlans();
  const active = plans?.find((p) => p.phase === 'ACTIVE' && p.day);
  if (active?.completedWorkoutId) {
    return (
      <Row
        icon={<Dumbbell size={18} />}
        title="Entreno hecho"
        detail={active.day?.name}
        to="/workout"
        action="Ver"
      />
    );
  }
  if (active?.day) {
    return (
      <Row
        icon={<Dumbbell size={18} />}
        title={active.day.name}
        detail={
          active.coachName ? `${active.programName} · ${active.coachName}` : active.programName
        }
        to="/workout"
        action="Empezar"
      />
    );
  }
  return (
    <Row
      icon={<Dumbbell size={18} />}
      title="Sin sesión programada"
      detail="Entreno libre cuando quieras"
      to="/workout"
      action="Entrenar"
    />
  );
}

function NutritionRow() {
  const date = useLocalToday();
  const { data } = useQuery({
    queryKey: ['nutrition', 'today-summary', date],
    queryFn: async () => {
      const [macros, logs] = await Promise.all([
        api.get<Macros>(`/nutrition/macros?date=${date}`),
        api.get<FoodLog[]>(`/nutrition/logs?date=${date}`),
      ]);
      const eaten = logs.data.reduce((sum, log) => sum + log.kcal, 0);
      return { eaten: Math.round(eaten), target: Math.round(macros.data.kcal) };
    },
    staleTime: 60 * 1000,
  });
  const detail = data
    ? data.target > 0
      ? `${formatNumber(data.eaten)} de ${formatNumber(data.target)} kcal`
      : `${formatNumber(data.eaten)} kcal`
    : undefined;
  return (
    <Row
      icon={<Utensils size={18} />}
      title="Comidas"
      detail={detail}
      to="/nutrition"
      action="Anotar"
    />
  );
}

/** Today's steps against the goal a coach set; nothing when nobody asked for steps. */
function StepsRow({ coaches }: { coaches: MyCoach[] }) {
  const goal = coaches.find((link) => link.setup?.stepGoal)?.setup?.stepGoal;
  const date = useLocalToday();
  const steps = useCalendarEntries('steps');
  if (!goal) return null;
  const today = steps.data?.get(date);
  return (
    <Row
      icon={<Footprints size={18} />}
      title="Pasos"
      detail={`${today != null ? formatNumber(today) : '0'} de ${formatNumber(goal)}`}
      to="/tracking"
      action="Anotar"
    />
  );
}

function CoachRow({ link }: { link: MyCoach }) {
  const { data, isError } = useMyCheckin(link.linkId);
  if (isError || !data) return null;
  const coach = personName(link.coach);
  const to = `/checkin/${encodeURIComponent(link.linkId)}`;
  if (!data.current) {
    return (
      <Row
        icon={<MessageSquare size={18} />}
        title="Seguimiento semanal pendiente"
        detail={`Para ${coach}`}
        to={to}
        action="Rellenar"
      />
    );
  }
  if (data.current.coachReply) {
    return (
      <Row
        icon={<MessageSquare size={18} />}
        title={`${coach} te ha respondido`}
        detail={data.current.coachReply}
        to={to}
        action="Leer"
      />
    );
  }
  return null;
}

/** The weigh-in first thing in the morning: its button takes you to the weight field on this page. */
function WeightRow({ today }: { today: number | null }) {
  return (
    <Row
      icon={<Scale size={18} />}
      title="Peso"
      detail={today != null ? `${formatNumber(today, 1)} kg anotado` : 'Aún sin pesarte hoy'}
      to={() => {
        const field = document.getElementById('peso-hoy');
        field?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        field?.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true });
      }}
      action={today != null ? 'Ver' : 'Anotar'}
    />
  );
}

/** What is planned for today: the weigh-in, the session, the food and, with a coach, the seguimiento. */
export function TodayCard({ showNutrition, weight }: Props) {
  const { data: coaches = [] } = useMyCoaches();
  return (
    <section aria-labelledby="today-card-title" className="card today-card p-4 mb-5">
      <h2
        id="today-card-title"
        className="m-0 text-xs font-bold uppercase tracking-wide"
        style={{ color: 'var(--text-secondary)' }}
      >
        Hoy
      </h2>
      <ul className="today-list m-0 list-none p-0">
        {weight && <WeightRow today={weight.today} />}
        <WorkoutRow />
        {showNutrition && <NutritionRow />}
        <StepsRow coaches={coaches} />
        {coaches.map((link) => (
          <CoachRow key={link.linkId} link={link} />
        ))}
      </ul>
    </section>
  );
}
