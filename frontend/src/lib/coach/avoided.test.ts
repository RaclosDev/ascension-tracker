import { describe, expect, it } from 'vitest';
import type { ProgramDay } from './coachPrograms';
import { avoidedIn } from './setup';

const day = (...ids: string[]) =>
  ({ exercises: ids.map((exerciseId) => ({ exerciseId })) }) as unknown as ProgramDay;

describe('avoidedIn', () => {
  it('names each ruled out exercise the program brings, once', () => {
    const avoided = [
      { exerciseId: 'squat', name: 'Sentadilla', reason: null },
      { exerciseId: 'dip', name: null, reason: null },
    ];
    expect(avoidedIn({ days: [day('squat', 'bench'), day('squat')] }, avoided)).toEqual([
      'Sentadilla',
    ]);
    expect(avoidedIn({ days: [day('bench')] }, avoided)).toEqual([]);
    expect(avoidedIn(undefined, avoided)).toEqual([]);
    expect(avoidedIn({ days: [day('squat')] }, undefined)).toEqual([]);
  });
});
