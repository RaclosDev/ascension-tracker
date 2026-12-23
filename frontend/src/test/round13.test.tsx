import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

vi.mock('../api/client', () => ({ default: { get: vi.fn(), post: vi.fn(), delete: vi.fn() } }));
import { newExercise } from '../lib/coach/coachPrograms';
import { gridText, parseReps, prescribedSet, protocolText } from '../lib/coach/prescription';
import { toPrescribedDay } from '../lib/coach/today';
import { doneText } from '../lib/coach/exerciseHistory';
import { stepInput } from '../utils/trackingMutations';
import { FoodSearchResultsList } from '../components/food/FoodSearchResultsList';
import type { FoodLog } from '../types/api';
import type { RecentSet } from '../lib/workout/types';

const plain = (text: string) => text.replace(/\u00a0/g, ' ');

describe('cardio and holds are prescribed in time', () => {
  const run = { ...newExercise('ex-0685', 'Correr'), loadHint: '5 km' };
  const plank = newExercise('base-core-plancha', 'Plancha');

  it('starts with a dose that makes sense and says its unit', () => {
    expect(plain(gridText(run))).toBe('1 × 30 min · 5 km');
    expect(plain(protocolText(plank))).toBe('3 × 45 s');
    expect(prescribedSet(plank, 0).text).toBe('45 s');
    expect(plain(gridText(newExercise('x', 'Remo con Barra')))).toBe('3 × 8–12');
  });

  it('reads what a coach would type', () => {
    expect(parseReps('45s', 's')).toEqual({ reps: 45, repsMax: null });
    expect(parseReps('1:30', 's')).toEqual({ reps: 90, repsMax: null });
    expect(parseReps('20-30 min', 'min')).toEqual({ reps: 20, repsMax: 30 });
    expect(parseReps('150', '')).toBeUndefined();
  });

  it('reaches the session of the athlete as minutes and kilometres', () => {
    const day = toPrescribedDay({
      id: 'd',
      week: 1,
      dayIndex: 1,
      name: 'Lunes',
      notes: null,
      exercises: [run, plank],
    });
    expect(day.exercises[0].cardio).toEqual({ distance: '5' });
    expect(day.exercises[1].cardio).toBeUndefined();
  });

  it('is read in seconds once done', () => {
    const set = { weight: '', reps: '60', completed: true, type: 'normal' } as RecentSet;
    expect(doneText([set], 's')).toBe('1 × 60 s');
  });
});

it('the steps of weight and steps start from the last figure', () => {
  expect(stepInput('weight', '80,2', 0.1, null)).toBe('80,3');
  expect(stepInput('weight', '', -0.5, 80)).toBe('79,5');
  expect(stepInput('weight', '', 0.1, null)).toBeNull();
  expect(stepInput('steps', '8.000', 1000, null)).toBe('9.000');
});

it('a food corrected since comes back with its figures of today and the last amount', () => {
  const pick = vi.fn();
  const yogurt = { id: 7, name: 'Yogur', brand: 'Marca', kcalPer100g: 60, proteinPer100g: 10 };
  render(
    <FoodSearchResultsList
      query=""
      savedFoods={[yogurt]}
      recentLogs={
        [{ id: 1, product: 'Yogur (Marca)', quantity: 250, kcal: 500 }] as unknown as FoodLog[]
      }
      offResults={[]}
      onSelectRecent={vi.fn()}
      onSelectSaved={pick}
      onSelectOff={vi.fn()}
      onOpenManual={vi.fn()}
    />,
  );
  const rows = screen.getAllByRole('button', { name: /Yogur/ });
  expect(rows).toHaveLength(1);
  expect(rows[0]).toHaveTextContent('60 kcal');
  fireEvent.click(rows[0]);
  expect(pick).toHaveBeenCalledWith(yogurt, 250);
});
