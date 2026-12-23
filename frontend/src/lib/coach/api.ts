import { useMemo } from 'react';
import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import api from '../../api/client';
import type { Exercise } from '../workout/types';
import type { CoachNotes, CoachSetup } from './setup';
import type { CoachFollowup, ReviewSchedule } from './coachSchedule';

export interface CoachPermissions {
  training: boolean;
  nutrition: boolean;
  body: boolean;
  /** Lets the coach assign programs. Only meaningful together with {@link training}. */
  editTraining: boolean;
  /** Lets the coach set calorie and macro targets. Only meaningful together with {@link nutrition}. */
  editNutrition: boolean;
}

export interface CoachPerson {
  name: string | null;
  email: string;
  picture: string | null;
}

export interface CoachClient {
  followup?: CoachFollowup;
  setup?: CoachSetup | null;
  notes?: CoachNotes | null;
  linkId: string;
  client: CoachPerson;
  permissions: CoachPermissions;
  since: string;
}

export interface MyCoach {
  setup?: CoachSetup | null;
  powerliftingEnabled?: boolean;
  coachPresentation?: string;
  followup?: CoachFollowup;
  linkId: string;
  coach: CoachPerson;
  permissions: CoachPermissions;
  since: string;
}

/** What the coach already knows about the client, so the client skips those onboarding steps. */
export interface InvitationProfile {
  sex: 'M' | 'F' | null;
  age: number | null;
  heightCm: number | null;
  startWeight: number | null;
  goalWeight: number | null;
  activityFactor: number | null;
  appModules: string | null;
}

export interface InvitationRequest {
  setup?: CoachSetup;
  clientName?: string;
  permissions?: CoachPermissions;
  profile?: InvitationProfile;
  /** Check-in weekday agreed at sign-up, 1 = Monday. */
  reviewDay?: number;
}

export interface PendingInvitation {
  id: string;
  clientName: string | null;
  permissions: CoachPermissions;
  prefilled: boolean;
  createdAt: string;
  expiresAt: string;
}

export interface CreatedInvitation extends PendingInvitation {
  token: string;
}

export interface InvitationPreview {
  coachPresentation?: string;
  review?: ReviewSchedule;
  setup?: CoachSetup | null;
  coach: CoachPerson;
  expiresAt: string;
  alreadyLinked: boolean;
  clientName: string | null;
  /** What the coach asked to see; the client starts from it and can change it. */
  requested: CoachPermissions;
  profile: InvitationProfile | null;
}

export interface AccessLogEntry {
  coach: CoachPerson;
  action: string;
  date: string;
  lastAt: string;
  hits: number;
}

export interface CoachTargets {
  kcal: number | null;
  macroStrategy: string | null;
  customProteinGrams: number | null;
  customFatGrams: number | null;
  customCarbsGrams: number | null;
}

export const PERMISSION_LABELS: Record<keyof CoachPermissions, { title: string; detail: string }> =
  {
    body: { title: 'Cuerpo', detail: 'Peso y pasos.' },
    training: { title: 'Entrenamiento', detail: 'Entrenamientos registrados y estadísticas.' },
    editTraining: {
      title: 'Pautar entrenamiento',
      detail: 'Asignarte bloques de entrenamiento. Nunca cambia lo que registras.',
    },
    nutrition: {
      title: 'Nutrición',
      detail: 'Comidas registradas y objetivos de calorías y macros.',
    },
    editNutrition: {
      title: 'Pautar nutrición',
      detail:
        'Fijarte calorías y macros para días de entreno y de descanso. Sustituye tus objetivos mientras esté activo.',
    },
  };

const ACTION_LABELS: Record<string, string> = {
  VIEW_WEIGHT: 'Peso',
  VIEW_STEPS: 'Pasos',
  VIEW_WORKOUTS: 'Entrenamientos',
  VIEW_POWERLIFTING: 'Perfil de powerlifting',
  EDIT_POWERLIFTING: 'Editar powerlifting',
  VIEW_NUTRITION: 'Comidas',
  VIEW_TARGETS: 'Objetivos de nutrición',
  VIEW_PROGRAMS: 'Bloques asignados',
  VIEW_CHECKINS: 'Seguimientos',
  VIEW_PHOTOS: 'Fotos de progreso',
  EDIT_TRAINING: 'Editar entrenamiento',
  EDIT_NUTRITION: 'Editar nutrición',
  COMMENT_WORKOUT: 'Comentar entrenamiento',
  COMMENT_DAY: 'Comentar un día',
  ASSIGN_PROGRAM: 'Asignar bloque',
  SET_NUTRITION_PLAN: 'Pautar nutrición',
};

/** An action nobody labelled yet still reads as words, never as a code. */
export const accessActionLabel = (action: string) => ACTION_LABELS[action] ?? 'Otros datos';

const dateFmt = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
export const formatCoachDate = (iso: string) =>
  dateFmt.format(new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T12:00:00` : iso));

/** Pautar needs seeing the data: dropping a scope drops its edit permission too. */
export const withScope = (
  permissions: CoachPermissions,
  scope: keyof CoachPermissions,
  checked: boolean,
): CoachPermissions => {
  const next = { ...permissions, [scope]: checked };
  if (!next.training) next.editTraining = false;
  if (!next.nutrition) next.editNutrition = false;
  return next;
};

export const scopeDisabled = (permissions: CoachPermissions, scope: keyof CoachPermissions) =>
  (scope === 'editTraining' && !permissions.training) ||
  (scope === 'editNutrition' && !permissions.nutrition);

export const personName = (person: CoachPerson) => person.name?.trim() || person.email;

export function apiErrorMessage(error: unknown, fallback: string): string {
  const response = (
    error as { response?: { status?: number; data?: { error?: string; message?: string } } }
  )?.response;
  // A server fault explains nothing to who reads it, and says it in English.
  if ((response?.status ?? 0) >= 500) return fallback;
  const data = response?.data;
  return data?.error || data?.message || fallback;
}

/**
 * Link the coach sends to a client. The token goes after the #, which never leaves the browser: in the
 * path it ended up in the logs of every server on the way.
 */
export const invitationPath = (token: string) => `/invitacion#${encodeURIComponent(token)}`;
export const invitationUrl = (token: string) =>
  new URL(invitationPath(token), window.location.origin).href;

/** The token of an open link: the new ones carry it after the #, the ones already sent in the path. */
export function invitationTokenFrom({ pathname, hash }: { pathname: string; hash: string }) {
  try {
    return decodeURIComponent(
      hash.slice(1) || (/^\/invitacion\/([^/]+)/.exec(pathname)?.[1] ?? ''),
    );
  } catch {
    return '';
  }
}

/** A server from before the token moved to the body answers 405: the old address still works there. */
async function withOldServer<T>(call: () => Promise<{ data: T }>, old: () => Promise<{ data: T }>) {
  try {
    return (await call()).data;
  } catch (error) {
    if ((error as { response?: { status?: number } })?.response?.status !== 405) throw error;
    return (await old()).data;
  }
}

const keys = {
  profile: ['coach', 'profile'] as const,
  invitations: ['coach', 'invitations'] as const,
  clients: ['coach', 'clients'] as const,
  client: (linkId: string, area: string) => ['coach', 'client', linkId, area] as const,
  myCoaches: ['coaching', 'coaches'] as const,
  accessLog: ['coaching', 'access-log'] as const,
};

// ---- Coach side ----

/** {@code access}: may turn coach mode on; coach mode is invite-only. */
export interface CoachProfileStatus {
  coach: boolean;
  access?: boolean;
}

/** Exportada para que el arranque la pida junto a los ajustes, sin esperar a montar el menú. */
export const coachProfileQuery = queryOptions({
  queryKey: keys.profile,
  queryFn: async () => (await api.get<CoachProfileStatus>('/coach/profile')).data,
});

export const useCoachProfile = (enabled = true) => useQuery({ ...coachProfileQuery, enabled });

export function useActivateCoach() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => (await api.post<CoachProfileStatus>('/coach/profile')).data,
    onSuccess: (data) => queryClient.setQueryData(keys.profile, data),
  });
}

export interface FormerClient {
  linkId: string;
  client: CoachPerson;
  since: string;
  endedAt: string | null;
}

/** Athletes the coach no longer works with; under the clients key so ending one refreshes it. */
export const useFormerClients = () =>
  useQuery({
    queryKey: ['coach', 'clients', 'former'],
    queryFn: async () => (await api.get<FormerClient[]>('/coach/clients/former')).data,
  });

export const useCoachInvitations = (enabled: boolean) =>
  useQuery({
    queryKey: keys.invitations,
    enabled,
    queryFn: async () => (await api.get<PendingInvitation[]>('/coach/invitations')).data,
  });

export function useCreateInvitation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (request?: InvitationRequest) =>
      (await api.post<CreatedInvitation>('/coach/invitations', request ?? {})).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.invitations }),
  });
}

/** A new link for a pending invitation whose link was lost; the old one stops working. */
export function useRenewInvitation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) =>
      (await api.post<CreatedInvitation>(`/coach/invitations/${encodeURIComponent(id)}/renew`))
        .data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.invitations }),
  });
}

export function useRevokeInvitation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/coach/invitations/${encodeURIComponent(id)}`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.invitations }),
  });
}

export const useCoachClients = (enabled: boolean) =>
  useQuery({
    queryKey: keys.clients,
    enabled,
    queryFn: async () => (await api.get<CoachClient[]>('/coach/clients')).data,
  });

/** « a Diego», for a notice about them wherever the coach is by then; nothing if it is not known. */
export function toClient(queryClient: QueryClient, linkId: string): string {
  const client = queryClient
    .getQueryData<CoachClient[]>(keys.clients)
    ?.find((link) => link.linkId === linkId)?.client;
  return client ? ` a ${personName(client).split(' ')[0]}` : '';
}

/** The link is gone (ended, or never this coach's): retrying or blaming the connection is wrong. */
export const isGone = (error: unknown) =>
  [403, 404].includes((error as { response?: { status?: number } })?.response?.status ?? 0);

export const coachClientQuery = (linkId: string) =>
  queryOptions({
    queryKey: ['coach', 'clients', linkId] as const,
    enabled: !!linkId,
    retry: (failures, error) => !isGone(error) && failures < 2,
    // The athlete grants permissions from their own device: pick them up without a reload.
    refetchOnWindowFocus: true,
    queryFn: async () =>
      (await api.get<CoachClient>(`/coach/clients/${encodeURIComponent(linkId)}`)).data,
  });

export function useCoachClient(linkId: string) {
  const queryClient = useQueryClient();
  return useQuery({
    ...coachClientQuery(linkId),
    // Coming from the roster, the athlete is already known: the file paints at once while it refreshes.
    placeholderData: () =>
      queryClient.getQueryData<CoachClient[]>(keys.clients)?.find((c) => c.linkId === linkId),
  });
}

export function useEndClient() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (linkId: string) => {
      await api.post(`/coach/clients/${encodeURIComponent(linkId)}/end`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.clients }),
  });
}

/**
 * One read-only area of a client's data, fetched only when the client shared it. A request whose path
 * changed before it answered is cancelled; with {@code keepPrevious} the last answer stays on screen while
 * the next one loads (search, pages), instead of going back to the loading state; with {@code reuseRecent}
 * an answer of the last 5 s is not asked for again when the part mounts once more.
 */
export function useClientData<T>(
  linkId: string,
  path: string,
  enabled: boolean,
  options: { keepPrevious?: boolean; reuseRecent?: boolean } = {},
) {
  return useQuery<T>({
    queryKey: keys.client(linkId, path),
    enabled,
    retry: false,
    placeholderData: options.keepPrevious ? keepPreviousData : undefined,
    // A part that mounts twice in a row (the calendar while the planning loads) reuses an answer of a
    // few seconds ago instead of asking again.
    refetchOnMount: /(^|\/)(day-)?comments?(\?|$)/.test(path)
      ? // The athlete may have answered since: Inicio says so, and opening it must show it.
        (query: { state: { dataUpdatedAt: number } }) =>
          Date.now() - query.state.dataUpdatedAt > 5_000 ? ('always' as const) : false
      : options.reuseRecent
        ? (query: { state: { dataUpdatedAt: number } }) =>
            Date.now() - query.state.dataUpdatedAt > 5_000
        : true,
    queryFn: async ({ signal }) =>
      (await api.get<T>(`/coach/clients/${encodeURIComponent(linkId)}/${path}`, { signal })).data,
  });
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The start of the local day {@code days} days ago, in ms. Reads that go back a fixed time («the last
 * year») use it instead of {@code Date.now()} so their key is the same all day and every screen shares
 * one cached answer.
 */
export function daysAgo(days: number, now = Date.now()) {
  const start = new Date(now - days * DAY_MS);
  start.setHours(0, 0, 0, 0);
  return start.getTime();
}

/** One year of sessions, the window of the heatmaps and the powerlifting charts. */
export const YEAR_DAYS = 364;

/** The client's own exercises, so their names show instead of a generic label. */
export const useClientCustomExercises = (linkId: string) =>
  useQuery({
    queryKey: keys.client(linkId, 'workouts/custom-exercises'),
    retry: false,
    queryFn: async () =>
      (
        await api.get<Exercise[]>(
          `/coach/clients/${encodeURIComponent(linkId)}/workouts/custom-exercises`,
        )
      ).data.map((ex) => ({ ...ex, custom: true })),
  });

/**
 * Those and the ones this coach prescribed them, even if deleted since: to put a name to what was done.
 * Not for choosing what to prescribe. If the second list fails, its names are what is missing.
 */
export const useClientNamedExercises = (linkId: string) => {
  const own = useClientCustomExercises(linkId);
  const given = useQuery({
    queryKey: keys.client(linkId, 'workouts/given-exercises'),
    retry: false,
    queryFn: async () =>
      (
        await api.get<Exercise[]>(
          `/coach/clients/${encodeURIComponent(linkId)}/workouts/given-exercises`,
        )
      ).data,
  });
  const data = useMemo(
    () => own.data && [...(given.data ?? []), ...own.data],
    [own.data, given.data],
  );
  return { ...own, data, isPending: own.isPending || given.isPending };
};

// ---- Client side ----

export const useInvitationPreview = (token: string, enabled = true) =>
  useQuery({
    queryKey: ['coaching', 'invitation', token],
    enabled: enabled && token !== '',
    retry: false,
    queryFn: async () =>
      withOldServer(
        () => api.post<InvitationPreview>('/coaching/invitations/preview', { token }),
        () => api.get<InvitationPreview>(`/coaching/invitations/${encodeURIComponent(token)}`),
      ),
  });

export function useAcceptInvitation(token: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (permissions: CoachPermissions) =>
      withOldServer(
        () => api.post<MyCoach>('/coaching/invitations/accept', { token, permissions }),
        () =>
          api.post<MyCoach>(
            `/coaching/invitations/${encodeURIComponent(token)}/accept`,
            permissions,
          ),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.myCoaches }),
  });
}

export const myCoachesQuery = queryOptions({
  queryKey: keys.myCoaches,
  queryFn: async () => (await api.get<MyCoach[]>('/coaching/coaches')).data,
});

export const useMyCoaches = () => useQuery(myCoachesQuery);

export function useUpdateCoachPermissions() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      linkId,
      permissions,
    }: {
      linkId: string;
      permissions: CoachPermissions;
    }) => {
      await api.patch(`/coaching/coaches/${encodeURIComponent(linkId)}`, permissions);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.myCoaches }),
  });
}

export function useEndCoach() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (linkId: string) => {
      await api.post(`/coaching/coaches/${encodeURIComponent(linkId)}/end`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.myCoaches }),
  });
}

export const useCoachAccessLog = () =>
  useQuery({
    queryKey: keys.accessLog,
    queryFn: async () => (await api.get<AccessLogEntry[]>('/coaching/access-log')).data,
  });

// ---- Invitation links opened while signed out ----

const PENDING_INVITATION_KEY = 'ascension:pending-invitation';
const TOKEN_FORMAT = /^[A-Za-z0-9_-]{43}$/;

// localStorage (no sessionStorage): el enlace suele abrirse en otra pestaña o navegador del que
// acaba iniciando sesión (WhatsApp, PWA, redirección de Google), y sessionStorage no sobrevive.
// Caduca a la semana, como la propia invitación.
const PENDING_INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function rememberPendingInvitation(token: string) {
  if (!TOKEN_FORMAT.test(token)) return;
  try {
    localStorage.setItem(
      PENDING_INVITATION_KEY,
      JSON.stringify({ token, expiresAt: Date.now() + PENDING_INVITATION_TTL_MS }),
    );
  } catch {
    // Almacenamiento bloqueado: el usuario tendrá que volver a abrir el enlace.
  }
}

/** The invitation opened before signing in, if any. Pure, so it is safe to call while rendering. */
export function peekPendingInvitation(): string | null {
  try {
    const raw = localStorage.getItem(PENDING_INVITATION_KEY);
    if (!raw) return null;
    const { token, expiresAt } = JSON.parse(raw) as { token?: unknown; expiresAt?: unknown };
    if (typeof token !== 'string' || !TOKEN_FORMAT.test(token)) return null;
    if (typeof expiresAt !== 'number' || expiresAt < Date.now()) return null;
    return token;
  } catch {
    return null;
  }
}

export function clearPendingInvitation() {
  try {
    localStorage.removeItem(PENDING_INVITATION_KEY);
    sessionStorage.removeItem(PENDING_INVITATION_KEY);
  } catch {
    // ignore
  }
}
