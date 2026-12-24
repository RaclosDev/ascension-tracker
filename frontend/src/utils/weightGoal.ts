import type { MyCoach } from '../lib/coach/api';
import type { UserSettings } from '../types/api';

/** The coach who set the goal weight they work to, if any. */
export const coachWithGoal = (coaches?: MyCoach[]) =>
  Array.isArray(coaches) ? coaches.find((coach) => coach.setup?.goalWeight) : undefined;

/** The goal weight a coach set wins over the one the user typed at sign-up: it is the one they work to. */
export function withGoalInForce<T extends Pick<UserSettings, 'goalWeight' | 'startWeight'>>(
  own: T,
  coaches?: MyCoach[],
): T {
  const setup = coachWithGoal(coaches)?.setup;
  return setup?.goalWeight
    ? { ...own, goalWeight: setup.goalWeight, startWeight: setup.goalStart ?? own.startWeight }
    : own;
}

/** Within this margin of the current weight the goal is to keep it, not to lose or gain. */
export const MAINTAIN_MARGIN_KG = 0.5;

export type WeightGoal = 'lose' | 'maintain' | 'gain';

export function weightGoal(current: number | null, goal: number | null): WeightGoal | null {
  if (!current || !goal) return null;
  if (Math.abs(goal - current) < MAINTAIN_MARGIN_KG) return 'maintain';
  return goal < current ? 'lose' : 'gain';
}
