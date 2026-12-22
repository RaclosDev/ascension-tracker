import { describe, expect, it } from 'vitest';
import { estimateWithEffort } from '../lib/powerlifting';
import { loadText, sessionLoad, sessionTimeProblem } from '../lib/workout/format';
import type { RecentExercise } from '../lib/workout/types';
import { foodProblem } from '../utils/manualFoodForm';
import { offBrand, offName } from '../utils/searchHelper';

const done = (weight: string, reps: string) => ({ weight, reps, completed: true, type: 'normal' });
const session = (...sets: ReturnType<typeof done>[]) =>
  [{ exerciseId: 'x', sets }] as unknown as RecentExercise[];

const catalog = new Map([['x', { name: 'Dominadas' }]]);
const load = (...sets: ReturnType<typeof done>[]) => sessionLoad(session(...sets), catalog);

describe('when a session was', () => {
  it('lasts between 1 and 999 minutes and is never in the future', () => {
    expect(sessionTimeProblem(Date.now(), 60)).toBeNull();
    expect(sessionTimeProblem(Date.now(), 99999)).toMatch('999');
    expect(sessionTimeProblem(Date.now(), -3)).toMatch('999');
    expect(sessionTimeProblem(Date.now() + 86_400_000, 60)).toMatch('futuro');
  });
});

describe('what a session moved', () => {
  it('is its kilos, or its repetitions when all of it was bodyweight', () => {
    expect(loadText(load(done('100', '5')))).toBe('500 kg');
    expect(load(done('', '12'), done('0', '10'))).toEqual({
      label: 'Repeticiones',
      value: 22,
      unit: 'reps',
    });
    const hold = new Map([['x', { name: 'Plancha' }]]);
    expect(loadText(sessionLoad(session(done('', '60')), hold))).toBe('60 s');
    expect(loadText(load(done('80', '0')))).toBe('—');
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
