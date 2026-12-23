import { expect, it } from 'vitest';
import { bestOf, exercisesNamed } from '../lib/workout/historySearch';
import type { CompletedWorkout, Exercise } from '../lib/workout/types';

const catalog = new Map(
  [
    ['a', 'Sentadilla Búlgara'],
    ['b', 'Sentadilla con Barra'],
    ['c', 'Press de Banca'],
  ].map(([id, name]) => [id, { id, name } as Exercise]),
);
const done = new Set(['a', 'b']);

it('finds the exercises done by any of their words, without accents', () => {
  expect(exercisesNamed('sentadilla', catalog, done)).toEqual(['a', 'b']);
  expect(exercisesNamed('bulgara sent', catalog, done)).toEqual(['a']);
  expect(exercisesNamed('press', catalog, done)).toEqual([]);
});

it('tells the heaviest set done of what was looked for', () => {
  const workout = {
    exercises: [
      {
        exerciseId: 'b',
        sets: [
          { weight: '100', reps: '5', completed: true },
          { weight: '102.5', reps: '3', completed: true },
          { weight: '140', reps: '1', completed: false },
        ],
      },
      { exerciseId: 'c', sets: [{ weight: '200', reps: '1', completed: true }] },
    ],
  } as unknown as CompletedWorkout;
  expect(bestOf(workout, ['b'], catalog)).toBe(
    '102,5\u00a0kg\u00a0×\u00a03\u00a0· Sentadilla con Barra',
  );
  expect(bestOf(workout, [], catalog)).toBeUndefined();
});
