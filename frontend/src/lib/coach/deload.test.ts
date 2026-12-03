import { describe, expect, it } from 'vitest';
import type { Program, ProgramExercise } from './coachPrograms';
import { deloadProgram } from './deload';

const week = (exercise: Partial<ProgramExercise>): Program => ({
  id: null,
  name: 'Semana',
  notes: null,
  weeks: 1,
  days: [
    {
      week: 1,
      dayIndex: 1,
      name: 'Lunes',
      notes: null,
      exercises: [{ sets: 4, targetRpe: 8, targetRir: null, ...exercise } as ProgramExercise],
    },
  ],
});

describe('deloadProgram', () => {
  it('drops a set, lowers the share of the TM and caps the effort at RPE 6', () => {
    const set = { kind: 'WORK' as const, reps: 4, rpe: 8.5, rir: null, load: null };
    const result = deloadProgram(
      week({
        prescription: {
          sets: [1, 2, 3, 4].map(() => ({
            ...set,
            load: { mode: 'PERCENT_TM' as const, amount: 89, unit: 'TOTAL' as const },
          })),
        },
      }),
    ).days[0].exercises[0];
    expect(result.sets).toBe(3);
    expect(result.targetRpe).toBe(6);
    expect(result.prescription?.sets?.map((s) => [s.rpe, s.load?.amount])).toEqual([
      [6, 80],
      [6, 80],
      [6, 80],
    ]);
  });

  it('keeps the top set, and back-offs keep following it', () => {
    const top = { kind: 'TOP' as const, reps: 2, rpe: 8, rir: null, load: null };
    const backoff = {
      kind: 'BACKOFF' as const,
      reps: 4,
      rpe: 7,
      rir: null,
      load: { mode: 'PERCENT_TOP' as const, amount: 90, unit: 'TOTAL' as const },
    };
    const result = deloadProgram(week({ prescription: { sets: [backoff, top] } })).days[0]
      .exercises[0];
    expect(result.prescription?.sets?.map((s) => s.kind)).toEqual(['BACKOFF', 'TOP']);
    expect(result.prescription?.sets?.[0].load?.amount).toBe(90);
  });

  it('takes 10 % off fixed kilos, rounded to the plates and never below one step', () => {
    const result = deloadProgram(
      week({
        sets: 3,
        targetRpe: 5,
        prescription: { load: { mode: 'KG', amount: 100, unit: 'TOTAL' } },
      }),
    ).days[0].exercises[0];
    expect(result.sets).toBe(2);
    expect(result.targetRpe).toBe(5);
    expect(result.prescription?.load?.amount).toBe(90);
  });
});
