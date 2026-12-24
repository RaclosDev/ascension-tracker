import { describe, expect, it } from 'vitest';
import { dropKilos, gridText as gridTextRaw, protocolText, withKilos } from './prescription';
import type { Program, ProgramExercise } from './coachPrograms';

/** The figures as read: the spaces that never break count as spaces. */
const gridText = (exercise: ProgramExercise) => gridTextRaw(exercise).replaceAll('\u00a0', ' ');

const set = (amount: number, resolvedKg: number | null) => ({
  kind: 'WORK' as const,
  reps: 3,
  rpe: 8,
  load: { mode: 'PERCENT_TM' as const, amount, lift: 'squat' as const, resolvedKg },
});

describe('the week card line', () => {
  it('never breaks a figure from its unit', () => {
    const exercise = {
      exerciseId: 'sq',
      sets: 1,
      prescription: { sets: [set(82.5, 92.5)] },
    } as unknown as ProgramExercise;
    expect(gridTextRaw(exercise).split('\u00a0· ')).toEqual([
      '1\u00a0×\u00a03',
      '92,5\u00a0kg (82,5\u00a0%)',
      'RPE\u00a08',
    ]);
  });

  it('keeps the kilos per dumbbell in one piece', () => {
    const exercise = {
      exerciseId: 'curl',
      sets: 3,
      repsMin: 10,
      repsMax: 12,
      targetRir: 1,
      prescription: { load: { mode: 'KG', amount: 16, unit: 'EACH' } },
    } as unknown as ProgramExercise;
    expect(gridTextRaw(exercise)).toContain('16\u00a0kg/manc.\u00a0· ');
  });

  it('reads a percentage of the TM in barbell kilos, with the percentage beside it', () => {
    const exercise = {
      exerciseId: 'sq',
      sets: 3,
      prescription: { sets: [set(82.5, 92.5), set(82.5, 92.5), set(82.5, 92.5)] },
    };
    expect(gridText(exercise as unknown as ProgramExercise)).toBe(
      '3 × 3 · 92,5 kg (82,5 %) · RPE 8',
    );
  });

  it('keeps the percentage alone while there is no TM to work the kilos out', () => {
    const exercise = { exerciseId: 'sq', sets: 1, prescription: { sets: [set(80, null)] } };
    expect(gridText(exercise as unknown as ProgramExercise)).toBe('1 × 3 · 80 % · RPE 8');
  });

  // As a template or an older week brings them: one load for every set, none of them written out.
  it('works them out the same when the sets are not told one by one', () => {
    const load = { mode: 'PERCENT_TM', amount: 85, unit: 'TOTAL', lift: 'squat', increment: 2.5 };
    const equal = (resolvedKg: number | null) =>
      ({
        exerciseId: 'sq',
        sets: 5,
        repsMin: 3,
        repsMax: 3,
        targetRpe: 8.5,
        prescription: { load: { ...load, resolvedKg }, sets: null },
      }) as unknown as ProgramExercise;
    expect(gridText(withKilos(equal(null), { squat: 170 }))).toBe(
      '5 × 3 · 145 kg (85 %) · RPE 8,5',
    );
    expect(protocolText(withKilos(equal(null), { squat: 170 }), true)).toContain('145 kg');
    // Published, the kilos given; without a maximum, the percentage alone.
    expect(gridText(withKilos(equal(140), { squat: 170 }))).toBe('5 × 3 · 140 kg (85 %) · RPE 8,5');
    expect(gridText(withKilos(equal(null), { squat: null }))).toBe('5 × 3 · 85 % · RPE 8,5');
  });

  it('works the kilos out from the TM when the saved week did not bring them', () => {
    const exercise = { exerciseId: 'sq', sets: 1, prescription: { sets: [set(82.5, null)] } };
    expect(gridText(withKilos(exercise as unknown as ProgramExercise, { squat: 112.5 }))).toBe(
      '1 × 3 · 92,5 kg (82,5 %) · RPE 8',
    );
  });

  it('keeps the kilos the athlete was given, and works them out again once it is a draft', () => {
    const exercise = {
      exerciseId: 'squat',
      sets: 1,
      prescription: { sets: [set(80, 80)] },
    } as unknown as ProgramExercise;
    const program = { days: [{ exercises: [exercise] }] } as unknown as Program;
    expect(gridText(withKilos(exercise, { squat: 120 }))).toContain('80 kg');
    const draft = dropKilos(program);
    expect(gridText(withKilos(draft.days[0].exercises[0], { squat: 120 }))).toContain('95 kg');
    expect(dropKilos(draft)).toBe(draft);
  });

  it('keeps a load shared by every set', () => {
    const load = { mode: 'PERCENT_TM' as const, amount: 80, lift: 'squat' as const };
    const exercise = {
      exerciseId: 'sq',
      sets: 4,
      prescription: { load, sets: [1, 2, 3, 4].map(() => ({ kind: 'WORK', reps: 4, rpe: 8 })) },
    };
    expect(gridText(withKilos(exercise as unknown as ProgramExercise, { squat: 180 }))).toBe(
      '4 × 4 · 145 kg (80 %) · RPE 8',
    );
  });

  it('reads a top set and its back-offs in kilos too', () => {
    const top = {
      kind: 'TOP' as const,
      reps: 3,
      rpe: 8,
      load: { mode: 'PERCENT_TM' as const, amount: 87.5, lift: 'squat' as const },
    };
    const back = {
      kind: 'BACKOFF' as const,
      reps: 3,
      rpe: 8,
      load: { mode: 'PERCENT_TOP' as const, amount: 90 },
    };
    const exercise = { exerciseId: 'sq', sets: 3, prescription: { sets: [top, back, back] } };
    expect(gridText(withKilos(exercise as unknown as ProgramExercise, { squat: 180 }))).toBe(
      '1 × 3 top 157,5 + 2 × 3 back-off 142,5 kg · RPE 8',
    );
  });
});
