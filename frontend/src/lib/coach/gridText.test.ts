import { describe, expect, it } from 'vitest';
import { gridText } from './prescription';
import type { ProgramExercise } from './coachPrograms';

const set = (amount: number, resolvedKg: number | null) => ({
  kind: 'WORK' as const,
  reps: 3,
  rpe: 8,
  load: { mode: 'PERCENT_TM' as const, amount, lift: 'squat' as const, resolvedKg },
});

describe('the week card line', () => {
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
});
