import { useSearchParams } from 'react-router-dom';

/** Who the landing is talking to: the athlete (default) or the coach (`?para=entrenadores`). */
export type Audience = 'athlete' | 'coach';

const PARAM = 'para';
const COACH_VALUE = 'entrenadores';

/** The audience lives in the address, so the coaches' landing can be shared as a link. */
export function useAudience(coachesAllowed: boolean) {
  const [params, setParams] = useSearchParams();
  const audience: Audience =
    coachesAllowed && params.get(PARAM) === COACH_VALUE ? 'coach' : 'athlete';
  const setAudience = (next: Audience) =>
    setParams(
      (current) => {
        const copy = new URLSearchParams(current);
        if (next === 'coach') copy.set(PARAM, COACH_VALUE);
        else copy.delete(PARAM);
        return copy;
      },
      { replace: true },
    );
  return [audience, setAudience] as const;
}
