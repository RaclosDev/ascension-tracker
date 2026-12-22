import { useCalendarEntries } from '../../hooks/useCalendarEntries';
import { useLocalToday } from '../../hooks/use-local-today';
import { personName, useMyCoaches, type MyCoach } from '../../lib/coach/api';
import { isDueInWeek } from '../../lib/coach/coachSchedule';
import { toPrescribedDay, useTodayPlans } from '../../lib/coach/today';
import { useWorkoutStore } from '../../lib/workout/store';
import { isReplyRead, useMyCheckin } from '../../lib/coach/checkins';

/** El entreno de hoy y lo que hace su botón de Inicio: seguirlo, verlo, empezarlo o elegir uno. */
export function useWorkoutToday() {
  const { data: plans } = useTodayPlans();
  const live = useWorkoutStore((s) => !!s.active);
  const plan = plans?.find((p) => p.phase === 'ACTIVE' && p.day);
  const day = plan?.day ?? null;
  const doneId = plan?.completedWorkoutId ?? null;
  const go = () => {
    const store = useWorkoutStore.getState();
    if (store.active) store.setTab('train');
    else if (doneId) {
      store.setDetailId(doneId);
      store.setTab('history');
    } else if (day) store.startFromProgramDay(toPrescribedDay(day));
    else {
      store.setTab('home');
      store.setStartOpen(true);
    }
  };
  const action = live ? 'Reanudar' : doneId ? 'Ver entreno' : day ? 'Empezar' : 'Entrenar';
  return { plan, day, done: !!doneId, live, action, go };
}

/** Los pasos de hoy y el objetivo que ha puesto un entrenador; null si nadie los pide. */
export function useStepGoalToday(): { done: number; goal: number } | null {
  const coaches = useMyCoaches().data;
  const date = useLocalToday();
  const steps = useCalendarEntries('steps');
  const goal = coaches?.find((link) => link.setup?.stepGoal)?.setup?.stepGoal;
  return goal ? { done: steps.data?.get(date) ?? 0, goal } : null;
}

export interface CoachNotice {
  title: string;
  detail: string;
  to: string;
  action: string;
}

/** Lo pendiente con un entrenador: el seguimiento de la semana o una respuesta aún sin leer. */
export function useCoachNotice(link: MyCoach): CoachNotice | null {
  const { data } = useMyCheckin(link.linkId);
  if (!data) return null;
  const coach = personName(link.coach);
  const to = `/checkin/${encodeURIComponent(link.linkId)}`;
  if (!data.current && !isDueInWeek(data.followup, data.weekStart)) return null;
  if (!data.current)
    return {
      title: 'Seguimiento semanal pendiente',
      detail: `Para ${coach}`,
      to,
      action: 'Rellenar',
    };
  if (data.current.coachReply && !isReplyRead(link.linkId, data.current))
    return {
      title: `${coach} te ha respondido`,
      detail: data.current.coachReply,
      to,
      action: 'Leer',
    };
  return null;
}
