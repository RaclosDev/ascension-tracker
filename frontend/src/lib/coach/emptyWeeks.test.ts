import { expect, it } from 'vitest';
import type { Program } from './coachPrograms';
import { emptyWeeks } from './emptyWeeks';

const block = (weeks: number, trained: number[], blank: number[] = []) =>
  ({
    weeks,
    days: [
      ...trained.map((week) => ({ week, exercises: [{}] })),
      ...blank.map((week) => ({ week, exercises: [] })),
    ],
  }) as unknown as Program;

it('names the weeks without sessions, the ones in the middle too', () => {
  expect(emptyWeeks(block(4, [1, 2, 3, 4]))).toBeNull();
  expect(emptyWeeks(block(4, [1, 1]))).toBe('Semanas 2–4 vacías');
  expect(emptyWeeks(block(3, [1, 3]))).toBe('Semana 2 vacía');
  expect(emptyWeeks(block(8, [1, 5, 7]))).toBe('Semanas 2–4, 6 y 8 vacías');
  // A session with nothing in it is not a week of training.
  expect(emptyWeeks(block(2, [1], [2]))).toBe('Semana 2 vacía');
});
