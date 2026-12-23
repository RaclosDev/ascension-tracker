import { expect, it } from 'vitest';
import { newExercise, type Program, type ProgramExercise } from '../lib/coach/coachPrograms';
import { sessionsWith, swapEverywhere, swapped } from '../lib/coach/swapExercise';

const press = (extra: Partial<ProgramExercise> = {}): ProgramExercise => ({
  ...newExercise('press', 'Press inclinado'),
  sets: 4,
  repsMin: 6,
  repsMax: 8,
  targetRir: 2,
  restSeconds: 150,
  notes: 'Pausa abajo',
  supersetGroup: 1,
  ...extra,
});
const program = (...weeks: ProgramExercise[][]): Program => ({
  id: 'p',
  name: 'Bloque',
  notes: null,
  weeks: weeks.length,
  days: weeks.map((exercises, i) => ({
    week: i + 1,
    dayIndex: 1,
    name: 'Torso',
    notes: null,
    exercises,
  })),
});
const to = { id: 'dips', name: 'Fondos' };

it('keeps the work and lets go of the kilos', () => {
  const kg = { mode: 'KG', amount: 60, unit: 'TOTAL' } as const;
  const top = { mode: 'PERCENT_TOP', amount: 90, unit: 'TOTAL' } as const;
  const set = { kind: 'WORK', reps: 6, rpe: null, rir: 2 } as const;
  const next = swapped(
    press({
      variantGrip: 'ancho',
      loadHint: 'pesado',
      prescription: {
        load: kg,
        sets: [
          { ...set, load: kg },
          { ...set, load: top },
        ],
      },
    }),
    to,
  );
  expect(next).toMatchObject({
    exerciseId: 'dips',
    exerciseName: 'Fondos',
    sets: 4,
    repsMin: 6,
    repsMax: 8,
    targetRir: 2,
    restSeconds: 150,
    notes: 'Pausa abajo',
    supersetGroup: 1,
    variantGrip: null,
    loadHint: null,
  });
  expect(next.prescription?.load).toBeNull();
  // A back-off is a share of the top set lifted that day, whatever the exercise.
  expect(next.prescription?.sets?.map((s) => s.load)).toEqual([null, top]);
});

it('starts from its own dose when it is counted in something else', () => {
  const next = swapped(press(), { id: 'plank', name: 'Plancha' });
  expect(next).toMatchObject({ sets: 3, repsMin: 45, restSeconds: 60, notes: 'Pausa abajo' });
});

it('changes every session with that same exercise and grip, and only those', () => {
  const p = program(
    [press()],
    [press(), press({ variantGrip: 'neutro' })],
    [newExercise('row', 'Remo')],
  );
  expect(sessionsWith(p, press())).toBe(2);
  const { program: next } = swapEverywhere(p, press(), to);
  expect(next.days.map((d) => d.exercises.map((e) => e.exerciseId))).toEqual([
    ['dips'],
    ['dips', 'press'],
    ['row'],
  ]);
});

it('undoes over what is there by then, also after being saved and read again', () => {
  const p = program([press({ loadHint: '60 kg' })], [press()]);
  const { program: next, undo } = swapEverywhere(p, p.days[0].exercises[0], to);
  const later = structuredClone(next);
  later.days[1].exercises[0] = newExercise('row', 'Remo');
  const back = undo(later);
  expect(back.days[0].exercises[0]).toEqual(p.days[0].exercises[0]);
  expect(back.days[1].exercises[0].exerciseId).toBe('row');
});
