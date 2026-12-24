import { useCalendarEntries } from '../../hooks/useCalendarEntries';
import { useLocalToday } from '../../hooks/use-local-today';
import { personName, useMyCoaches, type MyCoach } from '../../lib/coach/api';
import { isDueInWeek } from '../../lib/coach/coachSchedule';
import { WAITING_WORKOUT, toPrescribedDay, useTodayPlans } from '../../lib/coach/today';
import { useWorkoutStore } from '../../lib/workout/store';
import { isUnavailable, useWorkoutHistory } from '../../lib/workout/api';
import type { CompletedWorkout } from '../../lib/workout/types';
import { getLocalDateString } from '../../utils/dateHelper';
import { useQuery } from '@tanstack/react-query';
import { settingsQuery } from '../../lib/queries';
import { homeCheckinQuery, isReplyRead, unreadComment } from '../../lib/coach/checkins';

/**
 * El entreno de hoy y lo que hace su botón de Inicio: seguirlo, verlo, empezarlo o elegir uno. Con uno
 * en marcha manda ese; sin sesión pautada, el que ya se haya hecho hoy.
 */
export function useWorkoutToday() {
  const planned = useTodayPlans();
  const plans = planned.data;
  const active = useWorkoutStore((s) => s.active);
  const today = useLocalToday();
  const plan = plans?.find((p) => p.phase === 'ACTIVE' && p.day);
  const day = plan?.day ?? null;
  const history = useWorkoutHistory();
  const free = day
    ? undefined
    : (history.data?.pages[0]?.content as CompletedWorkout[] | undefined)?.find(
        (w) => getLocalDateString(new Date(w.startedAt)) === today,
      );
  const doneId = plan?.completedWorkoutId ?? free?.id ?? null;
  const live = !!active;
  // Of a free session already saved, only what was really done.
  const done = free && {
    ...free,
    exercises: free.exercises.filter((e) => e.sets.some((s) => s.completed)),
  };
  const shown = active ?? day ?? done;
  const go = () => {
    const store = useWorkoutStore.getState();
    if (store.active) store.setTab('train');
    else if (doneId === WAITING_WORKOUT) store.setTab('home');
    else if (doneId) {
      store.setDetailId(doneId);
      store.setTab('history');
    } else if (day) store.startFromProgramDay(toPrescribedDay(day));
    else {
      store.setTab('home');
      store.setStartOpen(true);
    }
  };
  const editing = active?.editingId ? active.startedAt : null;
  const action = editing
    ? 'Seguir editando'
    : live
      ? 'Reanudar'
      : doneId
        ? 'Ver entreno'
        : day
          ? 'Empezar'
          : 'Entrenar';
  // Asked and not answered: «Hoy no hay sesión» would be made up.
  const missing = (query: Parameters<typeof isUnavailable>[0] & { failureCount: number }) =>
    isUnavailable(query) || (query.data === undefined && query.failureCount > 0);
  const unknown = !shown && (missing(planned) || missing(history));
  return {
    plan,
    unknown,
    retry: () => {
      if (missing(planned)) void planned.refetch();
      if (missing(history)) void history.refetch();
    },
    name: shown ? shown.name || 'Entrenamiento' : null,
    exerciseIds: shown?.exercises.map((e) => e.exerciseId) ?? [],
    done: !!doneId && !live,
    live,
    editing,
    action,
    go,
  };
}

/** Still not known what there is to train today: «Hoy no hay sesión» would be a guess. */
export function useWorkoutTodayPending() {
  const plans = useTodayPlans();
  const history = useWorkoutHistory();
  const planned = plans.data?.some((p) => p.phase === 'ACTIVE' && p.day);
  // One that fails is not waited for: the home does not depend on it.
  const waiting = (query: { isLoading: boolean; failureCount: number }) =>
    query.isLoading && query.failureCount === 0;
  return waiting(plans) || (!planned && waiting(history));
}

/**
 * Los pasos diarios que pide un entrenador, con su nombre; si no los pide ninguno, los del plan de
 * peso propio. Sin saber si hay entrenador no se dice nada: el suyo manda.
 */
export function useStepGoal(): { steps: number; coach?: string } | null {
  const coaches = useMyCoaches().data;
  const own = useQuery(settingsQuery).data?.stepGoal;
  if (!Array.isArray(coaches)) return null;
  const link = coaches.find((c) => c.setup?.stepGoal);
  if (link?.setup?.stepGoal)
    return { steps: link.setup.stepGoal, coach: link.coach.name || 'tu entrenador' };
  return own ? { steps: own } : null;
}

/** Los pasos de hoy y su objetivo. Sin respuesta todavía, `done` es null: un 0 sería inventado. */
export function useStepGoalToday(): { done: number | null; goal: number } | null {
  const goal = useStepGoal()?.steps;
  const date = useLocalToday();
  const steps = useCalendarEntries('steps');
  return goal ? { done: steps.data ? (steps.data.get(date) ?? 0) : null, goal } : null;
}

export interface CoachNotice {
  title: string;
  detail: string;
  to: string;
  action: string;
  /** What to leave ready on the screen it leads to. */
  go?: () => void;
}

/** Lo pendiente con un entrenador: el seguimiento de la semana, o una respuesta o comentario sin leer. */
export function useCoachNotice(link: MyCoach): CoachNotice | null {
  const { data } = useQuery(homeCheckinQuery(link.linkId));
  if (!data) return null;
  const coach = personName(link.coach);
  const to = `/checkin/${encodeURIComponent(link.linkId)}`;
  // The one of last week is usually answered with this week's already pending: the reply goes first.
  const replied = [data.previous, data.current].find(
    (checkin) => checkin?.coachReply && !isReplyRead(link.linkId, checkin, data.replyReadAt),
  );
  if (replied?.coachReply)
    return {
      title: `${coach.split(' ')[0]} te ha respondido`,
      detail: replied.coachReply,
      to,
      action: 'Leer',
    };
  if (!data.current && isDueInWeek(data.followup, data.weekStart))
    return {
      title: 'Seguimiento pendiente',
      detail: `Para ${coach}`,
      to,
      action: 'Rellenar',
    };
  const comment = unreadComment(data.comments);
  if (!comment) return null;
  const { workoutId } = comment;
  return {
    title: `${coach.split(' ')[0]} ha comentado tu ${workoutId ? 'entreno' : 'semana'}`,
    detail: comment.text,
    to: workoutId ? '/workout' : to,
    action: 'Leer',
    go: workoutId
      ? () => {
          const store = useWorkoutStore.getState();
          store.setDetailId(workoutId);
          store.setTab('history');
        }
      : undefined,
  };
}
