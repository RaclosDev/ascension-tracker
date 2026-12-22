import { useQuery } from '@tanstack/react-query';
import api from '../../api/client';

/** Mirrors the backend ClientStatusDtos records. */
export type StatusLevel = 'GREEN' | 'AMBER' | 'RED';
type StatusReason =
  | 'INACTIVE'
  | 'CHECKIN_MISSING'
  | 'FEW_FOOD_LOGS'
  | 'WEIGHT_STALLED'
  | 'NO_PROGRAM'
  | 'NO_NUTRITION_PLAN';

export interface StatusSignal {
  reason: StatusReason;
  level: StatusLevel;
  value: number;
}

export interface ClientStatus {
  linkId: string;
  level: StatusLevel;
  lastActivity: string | null;
  lastWorkout?: string | null;
  lastCheckin?: string | null;
  /** CHANGED: delivered, with changes the athlete does not see yet. */
  nextWeekStatus?: 'DRAFT' | 'CHANGED' | 'SCHEDULED' | 'MISSING' | null;
  /** This week has sessions to copy into the next one. */
  repeatableWeek?: boolean;
  pendingReplies: number;
  /** Kilos gained (+) or lost (-) between the last week and three weeks earlier; null if unknown. */
  weightChange: number | null;
  signals: StatusSignal[];
}

export const LEVEL_ORDER: Record<StatusLevel, number> = { RED: 0, AMBER: 1, GREEN: 2 };

/** Weeks owed; 0 when nothing is. The longest wait goes first in every list. */
export const weeksWithoutCheckin = (status: ClientStatus | undefined): number =>
  status?.signals.find((signal) => signal.reason === 'CHECKIN_MISSING')?.value ?? 0;

export function signalText({ reason, value }: StatusSignal): string {
  switch (reason) {
    case 'INACTIVE':
      return `${value} días sin registrar nada`;
    case 'CHECKIN_MISSING':
      return value === 1
        ? 'Falta un seguimiento tras la fecha acordada'
        : `${value} semanas sin seguimiento`;
    case 'FEW_FOOD_LOGS':
      return `Comida registrada ${value} de 7 días`;
    case 'WEIGHT_STALLED':
      return `Pocos cambios de peso en las últimas ${value} semanas`;
    case 'NO_PROGRAM':
      return 'Sin entrenamiento pautado';
    case 'NO_NUTRITION_PLAN':
      return 'Sin pauta de nutrición';
  }
}

export const useClientStatus = (enabled: boolean, linkId?: string) =>
  useQuery({
    queryKey: linkId ? ['coach', 'clients', 'status', linkId] : ['coach', 'clients', 'status'],
    enabled,
    staleTime: 0,
    refetchOnWindowFocus: true,
    queryFn: async () =>
      linkId
        ? [
            (await api.get<ClientStatus>(`/coach/clients/${encodeURIComponent(linkId)}/status`))
              .data,
          ]
        : (await api.get<ClientStatus[]>('/coach/clients/status')).data,
  });
