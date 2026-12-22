import {
  queryOptions,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import api from '../../api/client';
import type { ProgramExercise } from './coachPrograms';
import type { ProgramOrigin } from '../workout/types';

/** One prescribed day of an assigned program, next to the workout the client logged for it. */
export interface ProgramSession {
  dayId: string;
  week: number;
  dayIndex: number;
  date: string;
  name: string;
  notes: string | null;
  exercises: ProgramExercise[];
  workoutId: string | null;
  workoutName: string | null;
  finishedAt: number | null;
  origin: ProgramOrigin | null;
  comment: string | null;
  completedSets?: number | null;
  recordedSets?: number | null;
}

export type SessionStatus = 'DONE' | 'MODIFIED' | 'PARTIAL' | 'MISSED' | 'PENDING';

export const SESSION_STATUS_LABELS: Record<SessionStatus, string> = {
  DONE: 'Hecho',
  PARTIAL: 'Parcial',
  MODIFIED: 'Hecho con cambios',
  MISSED: 'No registrado',
  PENDING: 'Pendiente',
};

/** Days before `today` (ISO date) without a workout count as missed. */
export function sessionStatus(session: ProgramSession, today: string): SessionStatus {
  if (
    session.workoutId &&
    session.completedSets != null &&
    session.recordedSets != null &&
    session.completedSets < session.recordedSets
  )
    return 'PARTIAL';
  if (session.workoutId) return session.origin === 'PRESCRIBED_MODIFIED' ? 'MODIFIED' : 'DONE';
  return session.date < today ? 'MISSED' : 'PENDING';
}

const clientPath = (linkId: string) => `/coach/clients/${encodeURIComponent(linkId)}`;
const sessionsKey = (linkId: string, assignmentId: string) =>
  ['coach', 'clients', linkId, 'programs', assignmentId, 'sessions'] as const;

const programSessionsQuery = (linkId: string, assignmentId: string) =>
  queryOptions({
    queryKey: sessionsKey(linkId, assignmentId),
    queryFn: async () =>
      (
        await api.get<ProgramSession[]>(
          `${clientPath(linkId)}/programs/${encodeURIComponent(assignmentId)}/sessions`,
        )
      ).data,
  });

export const useProgramSessions = (linkId: string, assignmentId: string) =>
  useQuery(programSessionsQuery(linkId, assignmentId));

/** The names of what several plans prescribed, by date; undefined until every plan has answered. */
export function useSessionNames(linkId: string, assignmentIds: string[]) {
  return useQueries({
    queries: assignmentIds.map((id) => programSessionsQuery(linkId, id)),
    combine: namesByDate,
  });
}
const namesByDate = (answers: { data?: ProgramSession[] }[]) =>
  answers.length && answers.every((answer) => answer.data)
    ? new Map(answers.flatMap((answer) => answer.data!).map((s) => [s.date, s.name]))
    : undefined;

/** The workouts that answer a prescribed session; undefined until every plan has answered. */
export function usePrescribedWorkouts(linkId: string, assignmentIds: string[]) {
  return useQueries({
    queries: assignmentIds.map((id) => programSessionsQuery(linkId, id)),
    combine: workoutIds,
  });
}
const workoutIds = (answers: { data?: ProgramSession[] }[]) =>
  answers.every((answer) => answer.data)
    ? new Set(answers.flatMap((answer) => answer.data!.flatMap((s) => s.workoutId ?? [])))
    : undefined;

/** Saves (text) or removes (null) the coach's comment on a workout. */
export function useSaveComment(linkId: string, assignmentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ workoutId, text }: { workoutId: string; text: string | null }) => {
      const path = `${clientPath(linkId)}/workouts/${encodeURIComponent(workoutId)}/comment`;
      if (text == null) await api.delete(path);
      else await api.put(path, { text });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: sessionsKey(linkId, assignmentId) });
      await queryClient.invalidateQueries({ queryKey: ['coach', 'clients', linkId] });
      await queryClient.invalidateQueries({ queryKey: ['coach', 'client', linkId] });
    },
  });
}

/** The coach's comment on one day of the athlete's week, with or without a workout. */
export interface DayComment {
  date: string;
  text: string;
  updatedAt: string;
}

/** Saves (text) or removes (null) the coach's comment on a day without a workout. */
export function useSaveDayComment(linkId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ date, text }: { date: string; text: string | null }) => {
      const path = `${clientPath(linkId)}/day-comments/${date}`;
      if (text == null) await api.delete(path);
      else await api.put(path, { text });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['coach', 'client', linkId] }),
  });
}
