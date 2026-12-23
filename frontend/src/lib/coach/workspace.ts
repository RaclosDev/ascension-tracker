import { differenceInCalendarDays, parseISO } from 'date-fns';
import { personName, useCoachClients, type CoachClient } from './api';
import { useWeekReview, type ReviewRow } from './weekReview';
import { clientTasks } from './tasks';
import { LEVEL_ORDER, useClientStatus, type ClientStatus } from './clientStatus';

export interface CoachRow {
  link: CoachClient;
  status: ClientStatus | undefined;
  /** The athlete's last full week, where their alerts come from. */
  review?: ReviewRow;
}

const followupSignals = (status: ClientStatus | undefined) => status?.signals ?? [];

const followupLevel = (status: ClientStatus | undefined) =>
  followupSignals(status).reduce<'GREEN' | 'AMBER' | 'RED'>(
    (level, signal) => (LEVEL_ORDER[signal.level] < LEVEL_ORDER[level] ? signal.level : level),
    'GREEN',
  );

/** Next week is still to be written, or something in it is not delivered yet. */
export const weekPending = ({ link, status }: CoachRow) =>
  link.setup?.services.training === true &&
  link.permissions.training &&
  ['MISSING', 'DRAFT', 'CHANGED'].includes(status?.nextWeekStatus ?? '');

/** The same words for the same week in every list. */
export const NEXT_WEEK = {
  MISSING: { label: 'Sin preparar', action: 'Preparar' },
  DRAFT: { label: 'Borrador', action: 'Terminar' },
  CHANGED: { label: 'Con cambios', action: 'Publicar' },
  SCHEDULED: { label: 'Publicada', action: 'Ver' },
} as const;

/** What to look at first: a reply owed, the week in red, something of the coach's to do, the other alerts. */
function urgency(row: CoachRow) {
  if (row.status?.pendingReplies) return 0;
  const levels = [followupLevel(row.status), row.review?.level];
  if (row.review?.level === 'RED') return 1;
  if (levels.includes('RED')) return 2;
  if (weekPending(row) || clientTasks(row).some((task) => task.owner === 'coach')) return 3;
  return levels.includes('AMBER') ? 4 : 5;
}

export function useCoachRoster() {
  const clients = useCoachClients(true);
  const status = useClientStatus(true);
  const review = useWeekReview(null);
  const weeks = new Map(
    Array.isArray(review.data?.rows) ? review.data.rows.map((row) => [row.linkId, row]) : [],
  );
  const byId = new Map(status.isError ? [] : status.data?.map((s) => [s.linkId, s]));
  const rows: CoachRow[] = (clients.data ?? [])
    .map((link) => ({
      link,
      status: byId.get(link.linkId),
      review: weeks.get(link.linkId),
    }))
    .sort(
      (a, b) =>
        urgency(a) - urgency(b) ||
        (b.status?.pendingReplies ?? 0) - (a.status?.pendingReplies ?? 0) ||
        personName(a.link.client).localeCompare(personName(b.link.client), 'es'),
    );
  const ready =
    clients.isSuccess &&
    status.isSuccess &&
    !status.isError &&
    rows.every((row) => row.status !== undefined);
  // The order by priority looks at both.
  const orderPending = status.isPending || review.isPending;
  return { clients, status, rows, ready, orderPending, alertsReady: review.isSuccess };
}

export function activityText(iso: string | null | undefined) {
  if (iso === undefined) return 'Actividad no disponible';
  if (iso === null) return 'Sin registros';
  const days = differenceInCalendarDays(new Date(), parseISO(iso));
  if (days <= 0) return 'Hoy';
  if (days === 1) return 'Ayer';
  return `Hace ${days} días`;
}

/** What of an athlete there is to see: someone coached only on nutrition has no training in the file. */
export function athleteParts(link: CoachClient) {
  const training = link.permissions.training && link.setup?.services.training !== false;
  const nutritionService = link.setup?.services.nutrition !== false;
  const nutrition = link.permissions.nutrition && nutritionService;
  // With nothing shared both pages would be empty: they leave the menu until there is something.
  const shared = link.permissions.body || nutrition || training;
  return { training, nutritionService, nutrition, shared };
}

/** Without a section the athlete opens on planning, or on the summary when there is none. */
export const clientHref = (linkId: string, section?: string) =>
  `/entrenador/atletas/${encodeURIComponent(linkId)}${section ? `?seccion=${section}` : ''}`;

export const searchName = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('es');
