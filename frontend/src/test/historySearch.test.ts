import { expect, it } from 'vitest';
import { bestOf, exercisesNamed } from '../lib/workout/historySearch';
import type { CompletedWorkout, Exercise, RecentWorkout } from '../lib/workout/types';

const catalog = new Map(
  [
    ['a', 'Sentadilla Búlgara'],
    ['b', 'Sentadilla con Barra'],
    ['c', 'Press de Banca'],
  ].map(([id, name]) => [id, { id, name } as Exercise]),
);
const done = [{ exercises: [{ exerciseId: 'b' }] }] as unknown as RecentWorkout[];

it('finds the exercises by any of their words, without accents, those done first', () => {
  expect(exercisesNamed('sentadilla', catalog, done)).toEqual(['b', 'a']);
  expect(exercisesNamed('bulgara sent', catalog, [])).toEqual(['a']);
  expect(exercisesNamed('remo', catalog, [])).toEqual([]);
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
    'Sentadilla con Barra · 102,5\u00a0kg\u00a0×\u00a03',
  );
  expect(bestOf(workout, [], catalog)).toBeUndefined();
});
