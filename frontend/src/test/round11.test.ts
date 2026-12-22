import { describe, expect, it } from 'vitest';
import { estimateWithEffort } from '../lib/powerlifting';
import { sessionLoad } from '../lib/workout/format';
import type { RecentExercise } from '../lib/workout/types';
import { foodProblem } from '../utils/manualFoodForm';
import { offBrand, offName } from '../utils/searchHelper';

const done = (weight: string, reps: string) => ({ weight, reps, completed: true, type: 'normal' });
const session = (...sets: ReturnType<typeof done>[]) =>
  [{ exerciseId: 'x', sets }] as unknown as RecentExercise[];

describe('what a session moved', () => {
  it('is its kilos, or its repetitions when all of it was bodyweight', () => {
    expect(sessionLoad(session(done('100', '5'))).text).toBe('500 kg');
    expect(sessionLoad(session(done('', '12'), done('0', '10')))).toEqual({
      label: 'Repeticiones',
      text: '22 reps',
    });
    expect(sessionLoad(session(done('80', '0'))).text).toBe('—');
  });
});

describe('estimate with the effort', () => {
  it('counts what was left, up to ten repetitions and only from RPE 6', () => {
    expect(estimateWithEffort(100, 5, 7)).toBeCloseTo(126.7, 1);
    expect(estimateWithEffort(100, 5, null)).toBeCloseTo(116.7, 1);
    expect(estimateWithEffort(100, 5, 4)).toBeCloseTo(116.7, 1);
    expect(estimateWithEffort(100, 9, 7)).toBeCloseTo(130, 1);
  });
});

describe('a food per 100 g', () => {
  const food = { kcal: '', protein: '', carbs: '', fat: '' };
  it('has a ceiling of 900 kcal and 100 g of macros', () => {
    expect(foodProblem({ ...food, kcal: '900', fat: '100' })).toBeNull();
    expect(foodProblem({ ...food, kcal: '9000' })).toMatch('900 kcal');
    expect(foodProblem({ ...food, protein: '60', carbs: '60' })).toMatch('100 g');
  });
});

describe('a product of the catalogue', () => {
  it('reads in Spanish and with one plain brand', () => {
    expect(offName({ product_name: 'Tortillas au blé', product_name_es: 'Tortillas' })).toBe(
      'Tortillas',
    );
    expect(offBrand({ brands: 'CARREFOUR FRANCE, CARREFOUR' })).toBe('Carrefour');
    expect(offBrand({ brands: 'IFA' })).toBe('IFA');
    expect(offBrand({})).toBe('');
  });
});
