import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../api/client';
import { getCachedUser } from '../context/AuthContext';
import { forgetLastSeen } from './lastSeen';

/** Mirrors the backend ConsentDtos records. */
export type ConsentKind = 'TERMS' | 'PRIVACY' | 'HEALTH_DATA' | 'AI_HEALTH' | 'COACH_TERMS';

interface ConsentAnswer {
  granted: boolean;
  version: string;
  at: string;
}

export interface ConsentStatus {
  /** Current version of the legal texts on the server. */
  version: string;
  /** Latest answer per kind; kinds never answered are absent. */
  consents: Partial<Record<ConsentKind, ConsentAnswer>>;
}

export interface ConsentChange {
  kind: ConsentKind;
  granted: boolean;
}

const KEY = ['consents'] as const;

/**
 * The blocking screen shows while the terms or privacy policy of the current version are not
 * accepted, or the health and AI questions were never answered (a "no" is a valid answer).
 */
export function needsConsentScreen(status: ConsentStatus): boolean {
  const accepted = (kind: ConsentKind) => {
    const answer = status.consents[kind];
    return answer?.granted === true && answer.version === status.version;
  };
  return (
    !accepted('TERMS') ||
    !accepted('PRIVACY') ||
    !status.consents.HEALTH_DATA ||
    !status.consents.AI_HEALTH
  );
}

const SAVED_KEY = 'ascension_consents';

/**
 * La última respuesta del servidor para esta cuenta. Con ella la app abre sin esperar a la red (y sin
 * cobertura); el servidor sigue siendo quien decide, y si los textos cambian la pantalla sale en cuanto
 * contesta. Se borra al cerrar sesión, como el resto de `ascension_*`.
 */
export function savedConsents(): ConsentStatus | null {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(SAVED_KEY) ?? 'null');
    if (!saved || typeof saved !== 'object' || !('email' in saved) || !('status' in saved))
      return null;
    if (!saved.email || saved.email !== getCachedUser()?.email) return null;
    const status = saved.status as ConsentStatus;
    return typeof status?.version === 'string' && status.consents ? status : null;
  } catch {
    return null;
  }
}

function saveConsents(status: ConsentStatus): void {
  try {
    const email = getCachedUser()?.email;
    if (email) localStorage.setItem(SAVED_KEY, JSON.stringify({ email, status }));
  } catch {
    // Sin almacenamiento, la app espera al servidor como siempre.
  }
  // Withdrawn here or on another device: what was kept to open the app with goes too.
  if (status.consents.HEALTH_DATA?.granted === false) void forgetLastSeen();
}

export function useConsents(enabled = true) {
  return useQuery<ConsentStatus>({
    queryKey: KEY,
    queryFn: async () => {
      const status = (await api.get<ConsentStatus>('/consents')).data;
      saveConsents(status);
      return status;
    },
    enabled,
    staleTime: 5 * 60 * 1000,
  });
}

export function useSaveConsents() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (consents: ConsentChange[]) =>
      (await api.post<ConsentStatus>('/consents', { consents })).data,
    onSuccess: (status) => {
      saveConsents(status);
      queryClient.setQueryData(KEY, status);
    },
  });
}
