import { expect, it } from 'vitest';
import { bestOf, datesNamed, exercisesNamed } from '../lib/workout/historySearch';
import type { CompletedWorkout, Exercise } from '../lib/workout/types';

const catalog = new Map(
  [
    ['a', 'Sentadilla Búlgara'],
    ['b', 'Sentadilla con Barra'],
    ['c', 'Press de Banca'],
  ].map(([id, name]) => [id, { id, name } as Exercise]),
);
type Ymd = [number, number, number];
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
      {
        exerciseId: 'd',
        sets: [
          { weight: '', reps: '45', completed: true },
          { weight: '', reps: '60', completed: true },
        ],
      },
    ],
  } as unknown as CompletedWorkout;
  expect(bestOf(workout, ['b'], catalog)).toBe(
    '102,5\u00a0kg\u00a0×\u00a03\u00a0· Sentadilla con Barra',
  );
  expect(bestOf(workout, [], catalog)).toBeUndefined();
  expect(bestOf(workout, ['d'], new Map([['d', { id: 'd', name: 'Plancha' } as Exercise]]))).toBe(
    '60\u00a0s\u00a0· Plancha',
  );
});

it.each([
  ['21 dic', [2026, 11, 21], [2026, 11, 22]],
  ['21 de Diciembre', [2026, 11, 21], [2026, 11, 22]],
  ['21/12', [2026, 11, 21], [2026, 11, 22]],
  ['21/12/25', [2025, 11, 21], [2025, 11, 22]],
  ['21 de diciembre de 2025', [2025, 11, 21], [2025, 11, 22]],
  ['28 dic', [2025, 11, 28], [2025, 11, 29]],
  ['31/12', [2025, 11, 31], [2026, 0, 1]],
  ['29 feb', [2024, 1, 29], [2024, 2, 1]],
  ['diciembre', [2026, 11, 1], [2027, 0, 1]],
  ['Diciembre 2025', [2025, 11, 1], [2026, 0, 1]],
  ['sept.', [2026, 8, 1], [2026, 9, 1]],
] as [string, Ymd, Ymd][])('reads «%s» as the days it names', (text, since, until) => {
  expect(datesNamed(text, new Date(2026, 11, 23, 12))).toEqual({
    since: new Date(...since).getTime(),
    until: new Date(...until).getTime(),
  });
});

it.each(['31/02', '0/12', '21/13', 'press', 'marcha', '21', '5x5', 'dic pierna', ''])(
  'takes «%s» for no date',
  (text) => expect(datesNamed(text, new Date(2026, 11, 23))).toBeUndefined(),
);
