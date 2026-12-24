import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getWorkoutAccount } from '../workout/accountIdentity';
import { useCoachClients, type CoachClient } from './api';

const KEY = 'ascension:coach-walk';
/** The weeks to hand in, as the list's own filter: «Volver» opens it on them. */
export const TO_HAND_IN = 'filtro=nextWeek';
interface Walk {
  account: string | null;
  /** The filters of the list, as they travel in the athlete's address. */
  list: string;
  ids: string[];
}

/** Leaves the list as it is on screen, to go from one athlete to the next without coming back to it. */
export function keepWalk(list: string, ids: string[]) {
  try {
    const walk: Walk = { account: getWorkoutAccount(), list, ids };
    sessionStorage.setItem(KEY, JSON.stringify(walk));
  } catch {
    // Without storage there are no arrows.
  }
}

/** The follow-ups and the athletes keep lists of their own: the same filters are other people. */
const reviewsList = (list: string) => `revisiones?${list}`;

/** Leaves the list of follow-ups as it is on screen; with nobody in it, the one before stays. */
export function useKeepReviewsWalk(list: string, ids: string[]) {
  const onScreen = ids.join(' ');
  useEffect(() => {
    if (onScreen) keepWalk(reviewsList(list), onScreen.split(' '));
  }, [list, onScreen]);
}

function readWalk(list: string | null): string[] {
  try {
    const walk = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Walk | null;
    return walk && walk.account === getWorkoutAccount() && walk.list === list ? walk.ids : [];
  } catch {
    return [];
  }
}

/**
 * The athletes of the list this file was opened from. It stays as it was: answered, an athlete leaves
 * «Por responder» and the ones after would change place under the coach.
 */
export function useWalk(): CoachClient[] {
  const [params] = useSearchParams();
  const filters = params.get('lista');
  const list = params.get('origen') === 'revisiones' ? reviewsList(filters ?? '') : filters;
  const [kept, setKept] = useState(() => ({ list, ids: readWalk(list) }));
  if (kept.list !== list) setKept({ list, ids: readWalk(list) });
  const clients = useCoachClients(kept.ids.length > 1).data;
  if (kept.ids.length < 2 || !Array.isArray(clients)) return [];
  // Only who is still the coach's.
  return kept.ids.flatMap((id) => clients.find((link) => link.linkId === id) ?? []);
}
