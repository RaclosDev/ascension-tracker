import { useCalendarEntries } from '../../hooks/useCalendarEntries';
import { useLocalToday } from '../../hooks/use-local-today';
import { personName, useMyCoaches, type MyCoach } from '../../lib/coach/api';
import { useWorkoutStore } from '../../lib/workout/store';
import { isReplyRead, useMyCheckin } from '../../lib/coach/checkins';

/** Deja abierto en Entreno el que ya está hecho, con el comentario del entrenador si lo hay. */
export function openWorkout(id: string) {
  const { setTab, setDetailId } = useWorkoutStore.getState();
  setDetailId(id);
  setTab('history');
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
  if (!data.current && data.followup?.schedule.paused) return null;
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
