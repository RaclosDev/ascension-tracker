import { expect, it } from 'vitest';
import { balancedMacros } from '../utils/nutritionCalculators';

it('shares out the same as the server: 22 % fat, 2 g/kg protein and the rest carbs', () => {
  expect(balancedMacros(2500, 80)).toEqual({ bP: 160, bF: 61, bC: 328 });
});

it('never gives more protein than the calories left after the fat', () => {
  const { bP, bF, bC } = balancedMacros(1200, 150);
  expect(bC).toBe(0);
  expect(bP).toBe(234);
  expect(Math.abs(bP * 4 + bC * 4 + bF * 9 - 1200)).toBeLessThan(8);
});
