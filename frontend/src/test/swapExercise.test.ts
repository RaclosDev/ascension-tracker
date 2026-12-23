import { expect, it } from 'vitest';
import { newExercise, type Program, type ProgramExercise } from '../lib/coach/coachPrograms';
import { sessionsWith, swapIn, swapped } from '../lib/coach/swapExercise';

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
  const { program: next } = swapIn(p, press(), to, true);
  expect(next.days.map((d) => d.exercises.map((e) => e.exerciseId))).toEqual([
    ['dips'],
    ['dips', 'press'],
    ['row'],
  ]);
});

it('undoes over what is there by then, also after being saved and read again', () => {
  const p = program([press({ loadHint: '60 kg' })], [press()]);
  const { program: next, undo } = swapIn(p, p.days[0].exercises[0], to, true);
  const later = structuredClone(next);
  later.days[1].exercises[0] = newExercise('row', 'Remo');
  later.days[0].exercises.unshift(newExercise('row', 'Remo'));
  const { program: back, left } = undo(later);
  expect(left).toBe(1);
  expect(back.days[0].exercises[1]).toEqual(p.days[0].exercises[0]);
  expect(back.days[1].exercises[0].exerciseId).toBe('row');
});

it('undoes only what the swap left: not the twin that was there nor what was edited since', () => {
  const twin = newExercise('dips', 'Fondos');
  const p = program([press(), twin], [press()]);
  const { program: next, undo } = swapIn(p, p.days[0].exercises[0], to, true);
  const later = structuredClone(next);
  later.days[0].exercises.reverse();
  later.days[1].exercises[0].sets = 9;
  const { program: back, left } = undo(later);
  expect(back.days[0].exercises).toEqual([twin, press()]);
  expect(back.days[1].exercises[0]).toMatchObject({ exerciseId: 'dips', sets: 9 });
  expect(left).toBe(1);
});

it('changes a single one of two alike, and keeps the kilometres of a run', () => {
  const p = program([press()], [press()]);
  const { program: next } = swapIn(p, p.days[1].exercises[0], to, false);
  expect(next.days.map((d) => d.exercises[0].exerciseId)).toEqual(['press', 'dips']);
  const run = { ...newExercise('running', 'Correr en Cinta'), loadHint: '5 km' };
  expect(swapped(run, { id: 'bike', name: 'Bicicleta' }).loadHint).toBe('5 km');
});

it('leaves alone a twin that was already the same as what the swap put', () => {
  const p = program([press(), swapped(press(), to)]);
  const { program: next, undo } = swapIn(p, p.days[0].exercises[0], to, false);
  const later = structuredClone(next);
  later.days[0].exercises[0].sets = 9;
  const { program: back, left } = undo(later);
  expect(back.days[0].exercises.map((e) => e.exerciseId)).toEqual(['dips', 'dips']);
  expect(left).toBe(1);
});
