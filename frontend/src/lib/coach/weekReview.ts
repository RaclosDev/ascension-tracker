import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { addDays, format, parseISO } from 'date-fns';
import api from '../../api/client';
import { formatNumber } from '../../utils/formatNumber';

type ReviewLevel = 'GREY' | 'GREEN' | 'AMBER' | 'RED';
type ReviewReason =
  | 'NOT_LOGGING'
  | 'FEW_WORKOUTS'
  | 'FEW_STEPS'
  | 'FEW_FOOD_DAYS'
  | 'KCAL_OFF'
  | 'WEIGHT_UP'
  | 'WEIGHT_FLAT'
  | 'WEIGHT_TOO_FAST'
  | 'CHECKIN_MISSING';

export interface ReviewSignal {
  reason: ReviewReason;
  level: ReviewLevel;
  /** Days, sessions or percent; for the weight, tenths of a percent. */
  value: number;
}

export interface ReviewRow {
  linkId: string;
  level: ReviewLevel;
  signals: ReviewSignal[];
  paused: boolean;
  starting: boolean;
  lastActivity: string | null;
  weight: {
    average: number | null;
    previous: number | null;
    change: number | null;
    changePercent: number | null;
    days: number;
  } | null;
  steps: { average: number | null; goal: number | null; days: number } | null;
  /** `free`: the ones among `done` that were not the plan's. */
  training: { done: number; planned: number; free?: number } | null;
  food: {
    days: number;
    kcal: number | null;
    kcalTarget: number | null;
    protein: number | null;
    proteinTarget: number | null;
    /** Days judged against the coach's plan: the kcal average is theirs alone. */
    planDays?: number;
  } | null;
  checkin: 'SENT' | 'REPLIED' | 'MISSING' | null;
  phone: string | null;
  contactedAt: string | null;
}

export interface ReviewWeek {
  start: string;
  days: number;
  rows: ReviewRow[];
}

/**
 * The coach's one list of alerts: what the last full week marks in red or amber for an athlete. Inicio, the
 * roster, the week view, the panel and Métricas all count and read them from here.
 */
export const alertSignals = (row: ReviewRow | undefined) =>
  row?.signals.filter((signal) => signal.level === 'RED' || signal.level === 'AMBER') ?? [];

/** «3 de 4 · 1 libre»: what they add on their own is not one of the coach's sessions. */
export function trainingText({ done, planned, free = 0 }: NonNullable<ReviewRow['training']>) {
  if (planned === 0) return `${done} sin pauta`;
  return `${done - free} de ${planned}${free > 0 ? ` · ${free} ${free === 1 ? 'libre' : 'libres'}` : ''}`;
}

/** Where in the athlete's file the reason of an alert is seen. */
export function alertSection({ reason }: ReviewSignal): string {
  switch (reason) {
    case 'FEW_WORKOUTS':
      return 'semana';
    case 'FEW_FOOD_DAYS':
    case 'KCAL_OFF':
      return 'nutricion';
    case 'CHECKIN_MISSING':
      return 'revisiones';
    default:
      return 'progreso';
  }
}

const key = (start: string | null) => ['coach', 'clients', 'week', start ?? 'last'] as const;

/** The Monday review; without a start, the last full week. */
export const useWeekReview = (start: string | null, enabled = true) =>
  useQuery({
    enabled,
    queryKey: key(start),
    queryFn: async () =>
      (
        await api.get<ReviewWeek>('/coach/clients/week', {
          params: start ? { start } : undefined,
        })
      ).data,
  });

export function useContactClient() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ linkId, phone }: { linkId: string; phone: string | null }) => {
      if (phone !== null)
        await api.put(`/coach/clients/${encodeURIComponent(linkId)}/contact`, { phone });
      await api.post(`/coach/clients/${encodeURIComponent(linkId)}/contacted`);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['coach', 'clients', 'week'] }),
  });
}

const percent = (tenths: number) => `${formatNumber(Math.abs(tenths) / 10, 1)} %`;

/** Why a row is where it is, in a few words a coach reads at a glance. */
export function reasonText(signal: ReviewSignal, back = false): string {
  const quiet =
    (signal.reason === 'FEW_WORKOUTS' && signal.level === 'RED') ||
    (signal.reason === 'FEW_FOOD_DAYS' && signal.value === 7);
  return `${plainReason(signal)}${back && quiet ? ' · ya ha vuelto' : ''}`;
}

/** Nothing that week, and logging again since it ended: the alert tells both. */
export const cameBack = (row: ReviewRow | undefined, week: ReviewWeek | undefined) =>
  !!row?.lastActivity &&
  !!week &&
  row.lastActivity >= format(addDays(parseISO(week.start), 7), 'yyyy-MM-dd');

function plainReason({ reason, level, value }: ReviewSignal): string {
  switch (reason) {
    case 'NOT_LOGGING':
      return `${value} días sin registrar nada`;
    case 'FEW_WORKOUTS':
      return level === 'RED'
        ? `Ningún entreno de ${value}`
        : `Le ${value === 1 ? 'falta 1 entreno' : `faltan ${value} entrenos`}`;
    case 'FEW_STEPS':
      return `Pasos al ${value} % del objetivo`;
    case 'FEW_FOOD_DAYS':
      return `${7 - value} de 7 días con comidas`;
    case 'KCAL_OFF':
      return `Come un ${Math.abs(value)} % ${value > 0 ? 'de más' : 'de menos'}`;
    case 'WEIGHT_UP':
      return `Se aleja del objetivo (${value > 0 ? '+' : '−'}${percent(value)})`;
    case 'WEIGHT_FLAT':
      return 'Peso sin cambios';
    case 'WEIGHT_TOO_FAST':
      return `Cambia demasiado rápido (${value > 0 ? '+' : '−'}${percent(value)})`;
    case 'CHECKIN_MISSING':
      return value === 1 ? 'Falta un seguimiento' : `${value} semanas sin seguimiento`;
  }
}

/** They sent the check-in, if it was due, and logged something: no alerts alone is not a good week. */
export const hadGoodWeek = (row: ReviewRow) =>
  !row.starting &&
  row.checkin !== 'MISSING' &&
  !!(row.training?.done || row.food?.days || row.weight?.days || row.steps?.days);

/** A first message for WhatsApp after the main reason, for the coach to edit before sending. */
export function contactMessage(
  name: string,
  signal: ReviewSignal | undefined,
  /** There is something logged to congratulate them for. */
  goodWeek = true,
): string {
  const hi = `Hola ${name}`;
  switch (signal?.reason) {
    case 'NOT_LOGGING':
      return `${hi}, llevas ${signal.value} días sin apuntar nada en la app. ¿Cómo va todo? Cuéntame y lo ajustamos.`;
    case 'FEW_FOOD_DAYS':
      return `${hi}, la semana pasada se quedaron días sin apuntar las comidas. ¿Te está costando algo? Lo vemos juntos.`;
    case 'FEW_WORKOUTS':
      return `${hi}, la semana pasada se quedaron entrenos sin hacer. ¿Qué pasó? Si hace falta, adaptamos la semana.`;
    case 'FEW_STEPS':
      return `${hi}, la semana pasada te quedaste por debajo del objetivo de pasos. ¿Probamos con un paseo corto después de comer?`;
    case 'CHECKIN_MISSING':
      return `${hi}, me falta tu seguimiento de la semana pasada. Cuando puedas, rellénalo en la app y lo reviso.`;
    case 'KCAL_OFF':
      return signal.value < 0
        ? `${hi}, la semana pasada comiste un ${Math.abs(signal.value)} % por debajo de lo pautado. ¿Te cuesta llegar o te sobra comida en algún plato? Lo ajustamos.`
        : `${hi}, la semana pasada comiste un ${signal.value} % por encima de lo pautado. ¿Hay algún momento del día que se te hace cuesta arriba? Lo vemos.`;
    case 'WEIGHT_UP':
      return `${hi}, la semana pasada el peso se movió en la dirección contraria. Es normal tener semanas así: cuéntame cómo ha ido y ajustamos lo que haga falta.`;
    case 'WEIGHT_FLAT':
      return `${hi}, el peso se quedó igual la semana pasada. Antes de cambiar nada, cuéntame cómo has ido con la pauta y los pasos.`;
    case 'WEIGHT_TOO_FAST':
      return `${hi}, la semana pasada el peso cambió más rápido de lo que buscamos. ¿Cómo te encuentras de energía? Puede que toque subir un poco la comida.`;
    case undefined:
      return goodWeek ? `${hi}, buena semana la pasada. ¡Sigue así!` : `${hi}, ¿cómo vas?`;
  }
}

/** wa.me wants the number with its country code and no «+»; without one, WhatsApp asks whom to send it to. */
export function whatsappUrl(phone: string | null, text: string) {
  const digits = (phone ?? '').replace(/\D/g, '');
  // A Spanish number typed without its prefix (nine digits) gets +34.
  const number =
    digits.length === 9 && !(phone ?? '').trim().startsWith('+') ? `34${digits}` : digits;
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}

/** What the coach does about it, for a list of next steps: the reason goes under it. */
export function reasonStep(signal: ReviewSignal): string {
  switch (alertSection(signal)) {
    case 'semana':
      return 'Revisar entrenos';
    case 'nutricion':
      return 'Revisar comidas';
    case 'revisiones':
      return 'Ver seguimiento';
    default:
      return signal.reason === 'FEW_STEPS'
        ? 'Revisar pasos'
        : signal.reason === 'NOT_LOGGING'
          ? 'Ver su último registro'
          : 'Revisar peso';
  }
}
