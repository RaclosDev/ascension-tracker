import { useMutation, useQuery, useQueryClient, type Query } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '../../api/client';
import { KEPT_WRITE_MS, useLastWrite } from '../lastWrite';
import { unsentUntil } from '../unsent';
import { apiErrorMessage, type CoachPerson } from './api';

export interface WorkoutComment {
  coach: CoachPerson;
  text: string;
  updatedAt: string;
  id?: string;
  /** What the athlete answered. */
  reply?: string | null;
  canReply?: boolean;
}

/** Sends (text) or takes back (null) the athlete's answer to a comment, on a workout or on a day. */
export function useReplyToComment(id: string) {
  const cache = useQueryClient();
  const mutationKey = ['coaching', 'comment-reply', id];
  const write = useMutation({
    mutationKey,
    scope: { id: mutationKey.join(':') },
    gcTime: KEPT_WRITE_MS,
    mutationFn: (text: string | null) =>
      unsentUntil(api.put(`/coaching/comments/${encodeURIComponent(id)}/reply`, { text })),
    onSuccess: async (_answer, reply) => {
      await cache.cancelQueries({ queryKey: ['coaching'], predicate: hasComment(id) });
      cache.setQueriesData<{ id?: string }[]>(
        { queryKey: ['coaching'], predicate: hasComment(id) },
        (list) => list?.map((item) => (item.id === id ? { ...item, reply } : item)),
      );
    },
    onError: (error) =>
      toast.error(
        `Tu respuesta no se ha enviado. ${apiErrorMessage(error, 'Sigue escrita donde estaba.')}`,
      ),
    meta: { ownNotice: true },
  });
  return { save: write.mutate, last: useLastWrite<string | null>(mutationKey) };
}

const hasComment = (id: string) => (query: Query) =>
  Array.isArray(query.state.data) &&
  query.state.data.some((item: { id?: string } | null) => item?.id === id);

/** Coach comments on one of the user's own workouts. */
export const useWorkoutComments = (workoutId: string | null) =>
  useQuery({
    queryKey: ['coaching', 'workouts', workoutId, 'comments'],
    enabled: Boolean(workoutId),
    // Home may have just told of one: what was read before is not the answer.
    refetchOnMount: 'always',
    queryFn: async () =>
      (
        await api.get<WorkoutComment[]>(
          `/coaching/workouts/${encodeURIComponent(workoutId!)}/comments`,
        )
      ).data,
  });
