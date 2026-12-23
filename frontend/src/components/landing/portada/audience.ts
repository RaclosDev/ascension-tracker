import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

/** Who the landing is talking to: the athlete (`/`) or the coach (`/entrenadores`). */
export type Audience = 'athlete' | 'coach';

const COACH_PATH = '/entrenadores';
export const audiencePath = (audience: Audience) => (audience === 'coach' ? COACH_PATH : '/');

/**
 * The audience lives in the address, so each landing has its own page to share and to index.
 * Old links with `?para=entrenadores` move to /entrenadores.
 */
export function useAudience(coachesAllowed: boolean): Audience {
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const legacy = new URLSearchParams(search).get('para') === 'entrenadores';
  useEffect(() => {
    if (legacy && coachesAllowed) navigate({ pathname: COACH_PATH, hash }, { replace: true });
  }, [legacy, coachesAllowed, navigate, hash]);
  return coachesAllowed && (pathname.replace(/\/+$/, '') === COACH_PATH || legacy)
    ? 'coach'
    : 'athlete';
}
