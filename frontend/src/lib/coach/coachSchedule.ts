import { useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../../api/client';

export interface ReviewSchedule {
  day: number;
  time: string;
  timeZone: string;
  paused: boolean;
}

export interface CoachFollowup {
  schedule: ReviewSchedule;
  startedAt: string;
  nextDueAt: string | null;
}

export const REVIEW_DAYS = [
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
  'Domingo',
];
export const defaultSchedule = (): ReviewSchedule => ({
  day: 7,
  time: '18:00',
  timeZone: 'Europe/Madrid',
  paused: false,
});
export const scheduleLabel = (schedule: ReviewSchedule) =>
  `${REVIEW_DAYS[schedule.day - 1]} · ${schedule.time.slice(0, 5)} · ${schedule.timeZone}`;

const dateLabel = (followup: CoachFollowup, date: Date) =>
  new Intl.DateTimeFormat('es-ES', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: followup.schedule.timeZone,
  }).format(date);

export function nextReviewLabel(followup: CoachFollowup): string {
  if (followup.schedule.paused) return 'Seguimiento en pausa';
  if (!followup.nextDueAt) return 'Sin próxima fecha';
  return dateLabel(followup, new Date(followup.nextDueAt));
}

const daysAfter = (date: Date | string, days: number) => {
  const moved = new Date(date);
  moved.setDate(moved.getDate() + days);
  return moved;
};

/** What the athlete reads over the form of a week: until when, or since when once its time has gone by. */
export function dueLabel(followup: CoachFollowup, weekStart: string): string {
  if (followup.schedule.paused) return 'En pausa, sin recordatorios';
  if (!followup.nextDueAt) return '';
  const weekEnd = daysAfter(`${weekStart}T00:00:00`, 7);
  const passed = new Date(followup.nextDueAt) >= weekEnd && isDueInWeek(followup, weekStart);
  return passed
    ? `Pendiente desde el ${dateLabel(followup, daysAfter(followup.nextDueAt, -7))}`
    : `Envíalo antes del ${nextReviewLabel(followup)}`;
}

/** Days left until the next follow-up, counted in calendar days of the athlete's time zone. */
export function nextReviewCountdown(followup: CoachFollowup, now = new Date()): string {
  if (followup.schedule.paused) return 'En pausa';
  if (!followup.nextDueAt) return 'Sin fecha';
  const day = (date: Date) =>
    Date.parse(
      new Intl.DateTimeFormat('en-CA', { timeZone: followup.schedule.timeZone }).format(date),
    );
  const days = Math.round((day(new Date(followup.nextDueAt)) - day(now)) / 86_400_000);
  if (days < 0) return days === -1 ? 'venció ayer' : `venció hace ${-days} días`;
  if (days === 0) return 'hoy';
  if (days === 1) return 'mañana';
  return `en ${days} días`;
}

/**
 * Whether the week that starts on `weekStart` has a follow-up to send: the first one after joining
 * is not due until a week later, so nothing is pending before then.
 */
export function isDueInWeek(followup: CoachFollowup | undefined, weekStart: string): boolean {
  if (!followup) return true;
  if (followup.schedule.paused) return false;
  const weekEnd = daysAfter(`${weekStart}T00:00:00`, 7);
  const first = daysAfter(followup.startedAt, 7);
  // The coach has not confirmed the day yet: from the second week on, any day of it will do.
  if (!followup.nextDueAt) return first < weekEnd;
  const next = new Date(followup.nextDueAt);
  if (next < weekEnd) return true;
  // Past this week's time the server already gives next week's: unsent, this one is still pending.
  const previous = daysAfter(next, -7);
  return previous < weekEnd && previous >= first;
}

/** `onSaved` runs even if the form that asked for it is gone by then. */
export function useSaveSchedule(linkId: string, onSaved?: () => void) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: async (schedule: ReviewSchedule) =>
      (
        await api.put<CoachFollowup>(
          `/coach/clients/${encodeURIComponent(linkId)}/schedule`,
          schedule,
        )
      ).data,
    onSuccess: () => {
      onSaved?.();
      return cache.invalidateQueries({ queryKey: ['coach', 'clients'] });
    },
  });
}
