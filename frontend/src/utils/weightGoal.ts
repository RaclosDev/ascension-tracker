/** Within this margin of the current weight the goal is to keep it, not to lose or gain. */
export const MAINTAIN_MARGIN_KG = 0.5;

export type WeightGoal = 'lose' | 'maintain' | 'gain';

export function weightGoal(current: number | null, goal: number | null): WeightGoal | null {
  if (!current || !goal) return null;
  if (Math.abs(goal - current) < MAINTAIN_MARGIN_KG) return 'maintain';
  return goal < current ? 'lose' : 'gain';
}
