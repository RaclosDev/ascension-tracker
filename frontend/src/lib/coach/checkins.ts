import { useEffect } from 'react';
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../../api/client';
import toast from 'react-hot-toast';
import { apiErrorMessage, toClient, type CoachPerson } from './api';
import type { ClientStatus } from './clientStatus';
import { unsentUntil } from '../unsent';
import { lastSeenCheckin } from '../lastSeen';
import type { CoachFollowup } from './coachSchedule';

/** Mirrors the backend CheckinDtos records. */
export interface CheckinTemplate {
  questions: string[];
  /** false while the coach still uses the default questions. */
  custom: boolean;
}

interface CheckinAnswer {
  question: string;
  answer: string;
}

export interface Checkin {
  id: string;
  linkId: string;
  weekStart: string;
  /** Only while the client shares body data. */
  weightAvg: number | null;
  energy: number;
  sleep: number;
  trainingAdherence: number | null;
  dietAdherence: number | null;
  answers: CheckinAnswer[];
  notes: string | null;
  coachReply: string | null;
  repliedAt: string | null;
  createdAt: string;
  updatedAt: string;
  updates?: { role: 'CLIENT' | 'COACH'; body: string; createdAt: string }[];
  submissionStatus?: 'PARTIAL' | 'FINAL';
}

export interface ClientCheckin {
  scoreKeys?: (keyof Scores)[];
  followup?: CoachFollowup;
  linkId: string;
  coach: CoachPerson;
  weekStart: string;
  questions: string[];
  current: Checkin | null;
  /** One of another week, answered lately. Missing from a server that does not send it yet. */
  previous?: Checkin | null;
  /** The latest first. Missing from a server that does not send them yet. */
  comments?: CoachComment[];
  /** When the last reply they read was written, on whichever device. */
  replyReadAt?: string | null;
}

/** What the coach said lately about one workout or, without one, about a day. */
export interface CoachComment {
  workoutId: string | null;
  day: string | null;
  text: string;
  updatedAt: string;
  /** Read on whichever device. */
  read?: boolean;
}

export type Scores = Pick<Checkin, 'energy' | 'sleep' | 'trainingAdherence' | 'dietAdherence'>;

export interface CheckinRequest extends Scores {
  answers: string[];
  notes: string;
  submissionStatus?: 'PARTIAL' | 'FINAL';
}

export const needsReply = (checkin: Checkin) =>
  !checkin.coachReply || (!!checkin.repliedAt && checkin.updatedAt > checkin.repliedAt);

const readKey = (linkId: string) => `ascension_checkin_read:${linkId}`;
const replyMark = (checkin: Checkin) => `${checkin.id}:${checkin.repliedAt ?? checkin.updatedAt}`;

/** Si ya se abrió esta respuesta del entrenador, en este dispositivo o en otro. */
export function isReplyRead(
  linkId: string,
  checkin: Checkin,
  replyReadAt?: string | null,
): boolean {
  if (isReadUpTo(checkin, replyReadAt)) return true;
  try {
    return localStorage.getItem(readKey(linkId)) === replyMark(checkin);
  } catch {
    return false;
  }
}

const isReadUpTo = ({ repliedAt }: Checkin, replyReadAt?: string | null) =>
  !!repliedAt && !!replyReadAt && new Date(replyReadAt) >= new Date(repliedAt);

export function markReplyRead(linkId: string, checkin: Checkin, replyReadAt?: string | null): void {
  // Without an answer it is tried again the next time it is opened; here it is read all the same.
  if (checkin.repliedAt && !isReadUpTo(checkin, replyReadAt))
    void api
      .put(`/coaching/coaches/${enc(linkId)}/reply-read`, { repliedAt: checkin.repliedAt })
      .catch(() => undefined);
  try {
    localStorage.setItem(readKey(linkId), replyMark(checkin));
  } catch {
    // Sin almacenamiento, el aviso sigue en el Inicio.
  }
}

const READ_COMMENTS_KEY = 'ascension_comments_read';
const READ_COMMENTS_MAX = 60;

/** Of those read here, the ones the account already has. */
const SENT_COMMENTS_KEY = 'ascension_comments_read_sent';

function readComments(key = READ_COMMENTS_KEY): string[] {
  try {
    const marks: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(marks) ? marks : [];
  } catch {
    return [];
  }
}

function keepComments(key: string, marks: string[]) {
  const all = [...new Set([...readComments(key), ...marks])];
  try {
    localStorage.setItem(key, JSON.stringify(all.slice(-READ_COMMENTS_MAX)));
  } catch {
    // Without storage the notice stays on Home.
  }
}

/** By the moment it was written, to the microsecond: changed later it is news again, moved it is not. */
export function unreadComment(comments: CoachComment[] = []): CoachComment | undefined {
  const read = new Set(readComments());
  return comments.find((c) => !c.read && !read.has(c.updatedAt));
}

export function markCommentsRead(shown: { updatedAt: string }[]): void {
  const marks = shown.map((c) => c.updatedAt);
  keepComments(READ_COMMENTS_KEY, marks);
  const sent = readComments(SENT_COMMENTS_KEY);
  const updatedAt = marks.filter((mark) => !sent.includes(mark)).slice(-READ_COMMENTS_MAX);
  if (!updatedAt.length) return;
  // Without an answer it is read here, and it is sent again the next time it is opened.
  void api
    .put('/coaching/comments-read', { updatedAt })
    .then(() => keepComments(SENT_COMMENTS_KEY, updatedAt))
    .catch(() => undefined);
}

export const SCORE_LABELS: Record<keyof Scores, string> = {
  energy: 'Energía',
  sleep: 'Sueño',
  trainingAdherence: 'Entreno cumplido',
  dietAdherence: 'Pauta cumplida',
};

export const SCORE_KEYS = Object.keys(SCORE_LABELS) as (keyof Scores)[];

const enc = encodeURIComponent;
export const replyKey = (linkId: string) => ['coach', 'checkin-reply', linkId];
const keys = {
  template: ['coach', 'checkin-template'] as const,
  client: (linkId: string) => ['coach', 'client', linkId, 'checkins'] as const,
  pending: ['coach', 'checkins', 'pending'] as const,
  mine: (linkId: string) => ['coaching', 'checkin', linkId] as const,
  history: (linkId: string) => ['coaching', 'checkins', linkId] as const,
};

// ---- Coach side ----

export const useCheckinTemplate = (enabled = true, linkId?: string) =>
  useQuery({
    queryKey: [...keys.template, linkId ?? 'default'],
    enabled,
    queryFn: async () =>
      (
        await api.get<CheckinTemplate>(
          linkId ? `/coach/clients/${enc(linkId)}/checkin-template` : '/coach/checkin-template',
        )
      ).data,
  });

export function useSaveCheckinTemplate(linkId?: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (questions: string[]) =>
      (
        await api.put<CheckinTemplate>(
          linkId ? `/coach/clients/${enc(linkId)}/checkin-template` : '/coach/checkin-template',
          { questions },
        )
      ).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.template }),
  });
}

export function useResetClientCheckinTemplate(linkId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.delete(`/coach/clients/${enc(linkId)}/checkin-template`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.template }),
  });
}

export function useAddCheckinUpdate(linkId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      ...request
    }: {
      id: string;
      body: string;
      expectedUpdatedAt: string;
      finalReview: boolean;
    }) =>
      (
        await api.post<Checkin>(
          `/coaching/coaches/${enc(linkId)}/checkins/${enc(id)}/updates`,
          request,
        )
      ).data,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: keys.mine(linkId) });
      void queryClient.invalidateQueries({ queryKey: keys.history(linkId) });
    },
  });
}

const clientCheckins = (linkId: string) => ({
  queryKey: keys.client(linkId),
  retry: false,
  queryFn: async () => (await api.get<Checkin[]>(`/coach/clients/${enc(linkId)}/checkins`)).data,
});

/**
 * The athlete's check-ins, read again on every visit. With {@code reuseRecent} an answer of a few seconds
 * ago is kept instead: the calendar mounts twice while the planning loads and asked twice.
 */
export const useClientCheckins = (linkId: string, { reuseRecent = false } = {}) =>
  useQuery({
    ...clientCheckins(linkId),
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchOnMount: reuseRecent
      ? (query: { state: { dataUpdatedAt: number } }) =>
          Date.now() - query.state.dataUpdatedAt > 5_000
      : true,
  });

/**
 * Warms the athlete's check-ins without a request of its own when the page already read them a moment
 * ago: a warm-up that mounted a query of its own asked for them a second time.
 */
export function usePrefetchClientCheckins(linkId: string) {
  const queryClient = useQueryClient();
  useEffect(() => {
    void queryClient.prefetchQuery({ ...clientCheckins(linkId), staleTime: 30_000 });
  }, [queryClient, linkId]);
}

/** The newest check-in of a client still waiting for the coach's reply, as the review list shows it. */
export interface PendingCheckin {
  linkId: string;
  id: string;
  weekStart: string;
  energy: number;
  sleep: number;
  answers: CheckinAnswer[];
}

/** Every client's pending check-in in one request, keyed by link, for the review list. */
export const usePendingCheckins = (enabled = true) =>
  useQuery({
    queryKey: keys.pending,
    enabled,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    queryFn: async () => (await api.get<PendingCheckin[]>('/coach/checkins/pending')).data,
    select: (list) => new Map(list.map((checkin) => [checkin.linkId, checkin])),
  });

/**
 * Sends the coach's reply, or corrects it: it shows as sent from the tap and is taken back if refused.
 * `onSent` forgets the draft, which until then keeps what was written.
 */
export function useReplyCheckin(linkId: string, onSent: () => void) {
  const queryClient = useQueryClient();
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: keys.client(linkId) });
    // The pending replies count on the client list, and the review list.
    void queryClient.invalidateQueries({ queryKey: ['coach', 'clients', 'status'] });
    void queryClient.invalidateQueries({ queryKey: keys.pending });
  };
  return useMutation({
    mutationKey: replyKey(linkId),
    meta: { ownNotice: true },
    onMutate: async ({ id, reply, edit }) => {
      await queryClient.cancelQueries({ queryKey: keys.client(linkId) });
      const before = queryClient
        .getQueryData<Checkin[]>(keys.client(linkId))
        ?.find((item) => item.id === id);
      queryClient.setQueryData<Checkin[]>(keys.client(linkId), (list) =>
        list?.map((item) =>
          item.id === id
            ? {
                ...item,
                coachReply: reply.trim(),
                // Never before what it answers, whatever this device's clock says.
                repliedAt: edit
                  ? item.repliedAt
                  : [new Date().toISOString(), item.updatedAt].sort().at(-1)!,
                // The one before stays in the conversation.
                updates:
                  !edit && item.coachReply
                    ? [
                        ...(item.updates ?? []),
                        {
                          role: 'COACH' as const,
                          body: item.coachReply,
                          createdAt: item.repliedAt ?? item.updatedAt,
                        },
                      ]
                    : item.updates,
              }
            : item,
        ),
      );
      if (!edit) {
        await queryClient.cancelQueries({ queryKey: ['coach', 'clients', 'status'] });
        queryClient.setQueriesData<ClientStatus[]>(
          { queryKey: ['coach', 'clients', 'status'] },
          (list) =>
            Array.isArray(list)
              ? list.map((status) =>
                  status.linkId === linkId
                    ? { ...status, pendingReplies: Math.max(0, status.pendingReplies - 1) }
                    : status,
                )
              : list,
        );
      }
      return before;
    },
    mutationFn: async ({
      id,
      reply,
      expectedUpdatedAt,
      edit = false,
    }: {
      id: string;
      reply: string;
      expectedUpdatedAt: string;
      /** Corrects the reply already sent instead of adding one. */
      edit?: boolean;
    }) =>
      (
        await unsentUntil(
          api.put<Checkin>(`/coach/clients/${enc(linkId)}/checkins/${enc(id)}/reply`, {
            reply,
            expectedUpdatedAt,
            edit,
          }),
        )
      ).data,
    onSuccess: (data) => {
      queryClient.setQueryData<Checkin[]>(keys.client(linkId), (previous) =>
        previous?.map((item) => (item.id === data.id ? data : item)),
      );
      onSent();
      refresh();
    },
    onError: (error, { id, edit }, before) => {
      if (before)
        queryClient.setQueryData<Checkin[]>(keys.client(linkId), (list) =>
          list?.map((item) => (item.id === id ? before : item)),
        );
      refresh();
      toast.error(
        `Tu ${edit ? 'corrección' : 'respuesta'}${toClient(queryClient, linkId)} no se ha enviado. ${apiErrorMessage(error, 'Se conserva el borrador.')}`,
      );
    },
  });
}

// ---- Client side ----

export const myCheckinQuery = (linkId: string) =>
  queryOptions({
    queryKey: keys.mine(linkId),
    // The start asks for it before Home is drawn: a moment later it is not asked for again.
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    retry: false,
    queryFn: async () =>
      (await api.get<ClientCheckin>(`/coaching/coaches/${enc(linkId)}/checkin`)).data,
  });

/** The screen of the check-in itself: always read again, or an answer just sent would not be there. */
export const useMyCheckin = (linkId: string) =>
  useQuery({
    ...myCheckinQuery(linkId),
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
  });

/** For the row of Home, which can show the one of the last visit while this one arrives. */
export const homeCheckinQuery = (linkId: string) => ({
  ...myCheckinQuery(linkId),
  placeholderData: () => lastSeenCheckin(linkId),
});

export const useMyCheckinHistory = (linkId: string) =>
  useQuery({
    queryKey: keys.history(linkId),
    staleTime: 0,
    refetchOnWindowFocus: true,
    queryFn: async () =>
      (await api.get<Checkin[]>(`/coaching/coaches/${enc(linkId)}/checkins`)).data,
  });

/** What this coach said about the days of this week and the last one, which is when it gets reviewed. */
export const useMyDayComments = (linkId: string, weekStart: string | undefined) =>
  useQuery({
    queryKey: [...keys.mine(linkId), 'day-comments', weekStart],
    enabled: !!weekStart,
    retry: false,
    refetchOnMount: 'always',
    queryFn: async () => {
      const shifted = (days: number) => {
        const day = new Date(`${weekStart}T12:00:00Z`);
        day.setUTCDate(day.getUTCDate() + days);
        return day.toISOString().slice(0, 10);
      };
      return (
        await api.get<
          { date: string; text: string; updatedAt: string; id?: string; reply?: string | null }[]
        >(`/coaching/coaches/${enc(linkId)}/day-comments`, {
          params: { from: shifted(-7), to: shifted(6) },
        })
      ).data;
    },
  });

export function useSendCheckin(linkId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (request: CheckinRequest) =>
      (await api.put<Checkin>(`/coaching/coaches/${enc(linkId)}/checkin`, request)).data,
    // Refused because the coach answered meanwhile: the form gives way to what is there now.
    onError: () => queryClient.invalidateQueries({ queryKey: keys.mine(linkId) }),
    onSuccess: (sent) => {
      // What was sent is there at once: the next read may take long, or fail, and the form came back empty.
      queryClient.setQueryData<ClientCheckin>(
        keys.mine(linkId),
        (was) => was && { ...was, current: sent },
      );
      queryClient.invalidateQueries({ queryKey: keys.mine(linkId) });
      queryClient.invalidateQueries({ queryKey: keys.history(linkId) });
    },
  });
}
