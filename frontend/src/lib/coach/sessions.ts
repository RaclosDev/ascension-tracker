import {
  queryOptions,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { useEffect } from 'react';
import toast from 'react-hot-toast';
import api from '../../api/client';
import { unsentUntil } from '../unsent';
import { KEPT_WRITE_MS, useLastWrite } from '../lastWrite';
import { apiErrorMessage, toClient } from './api';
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
type Refresh = (queryClient: QueryClient, text: string | null) => Promise<unknown>;

/** `about`: the workout or the day. One at a time, so that the last text written is the one that stays. */
function useCommentWrite(linkId: string, about: string, path: string, refresh: Refresh) {
  const queryClient = useQueryClient();
  const mutationKey = ['coach', 'comment', linkId, about];
  const write = useMutation({
    mutationKey,
    scope: { id: mutationKey.join(':') },
    gcTime: KEPT_WRITE_MS,
    mutationFn: async (text: string | null) => {
      await unsentUntil(text == null ? api.delete(path) : api.put(path, { text }));
    },
    // Until it is read back it counts as on its way: the text before it does not show again.
    onSuccess: (_answer, text) => refresh(queryClient, text),
    onError: (error) =>
      toast.error(
        `Tu comentario${toClient(queryClient, linkId)} no se ha guardado. ${apiErrorMessage(error, 'Sigue escrito donde estaba.')}`,
      ),
    meta: { ownNotice: true },
  });
  return { save: write.mutate, last: useLastWrite<string | null>(mutationKey) };
}

/** Saves (text) or removes (null) the coach's comment on the workout of a session. */
export const useSaveComment = (linkId: string, assignmentId: string, workoutId: string) =>
  useCommentWrite(
    linkId,
    workoutId,
    `${clientPath(linkId)}/workouts/${encodeURIComponent(workoutId)}/comment`,
    (queryClient, text) => {
      // Known without reading it again, which may fail.
      queryClient.setQueryData(
        ['coach', 'client', linkId, `workouts/${encodeURIComponent(workoutId)}/comment`],
        (before: CommentAnswer | undefined) => (text ? { ...before, text } : { text: '' }),
      );
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: sessionsKey(linkId, assignmentId) }),
        queryClient.invalidateQueries({ queryKey: ['coach', 'client', linkId] }),
      ]);
    },
  );

/** The coach's comment on one day of the athlete's week, with or without a workout. */
export interface DayComment extends CommentAnswer {
  date: string;
  text: string;
  updatedAt: string;
}

/** What the athlete answered to a comment. */
export interface CommentAnswer {
  id?: string | null;
  reply?: string | null;
  repliedAt?: string | null;
}

const answersRead = new Set<string>();
/** Seen, an answer is no longer news on Home. One changed since then is. */
export function useReplyRead(answer: CommentAnswer | undefined) {
  const queryClient = useQueryClient();
  const { id, reply, repliedAt } = answer ?? {};
  useEffect(() => {
    const mark = `${id}:${repliedAt}`;
    if (!id || !reply || !repliedAt || answersRead.has(mark)) return;
    answersRead.add(mark);
    void api
      .put(`/coach/comments/${encodeURIComponent(id)}/reply-read`, { repliedAt })
      .then(() => queryClient.invalidateQueries({ queryKey: ['coach', 'home'] }))
      // Not told, it stays as news and is sent again the next time it is seen.
      .catch(() => answersRead.delete(mark));
  }, [id, reply, repliedAt, queryClient]);
}

/** Saves (text) or removes (null) the coach's comment on a day without a workout. */
export const useSaveDayComment = (linkId: string, date: string) =>
  useCommentWrite(
    linkId,
    date,
    `${clientPath(linkId)}/day-comments/${date}`,
    (queryClient, text) => {
      queryClient.setQueriesData<DayComment[]>(
        {
          queryKey: ['coach', 'client', linkId],
          // Only the lists read with that day in them: «day-comments?from=…&to=…».
          predicate: ({ queryKey: [, , , path] }) => {
            const range = /^day-comments\?from=(.+)&to=(.+)$/.exec(String(path));
            return !!range && range[1] <= date && date <= range[2];
          },
        },
        (days) =>
          days && [
            ...days.filter((day) => day.date !== date),
            ...(text == null
              ? []
              : [
                  {
                    ...days.find((day) => day.date === date),
                    date,
                    text,
                    updatedAt: new Date().toISOString(),
                  },
                ]),
          ],
      );
      return queryClient.invalidateQueries({ queryKey: ['coach', 'client', linkId] });
    },
  );
