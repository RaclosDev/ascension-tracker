import { describe, expect, it } from 'vitest';
import type { Program, ProgramDay } from '../lib/coach/coachPrograms';
import { macroFits } from '../lib/coach/nutritionDraft';
import { renameDays } from '../lib/coach/weekBoard';
import { cameBack, reasonText, type ReviewRow, type ReviewWeek } from '../lib/coach/weekReview';
import { sessionMinutes } from '../lib/workout/format';

const day = (dayIndex: number, name: string, ...ids: string[]) =>
  ({
    week: 1,
    dayIndex,
    name,
    exercises: ids.map((exerciseId) => ({ exerciseId })),
  }) as unknown as ProgramDay;
const week = (...days: ProgramDay[]) => ({ weeks: 1, days }) as unknown as Program;

describe('the automatic name of a day', () => {
  it('follows the session to another day, and a name the coach wrote stays', () => {
    const moved = renameDays(week(day(3, 'Día 3', 'x')), week(day(5, 'Día 3', 'x')));
    expect(moved.days[0].name).toBe('Día 5');
    const named = renameDays(week(day(3, 'Torso', 'x')), week(day(5, 'Torso', 'x')));
    expect(named.days[0].name).toBe('Torso');
  });
});

describe('an athlete who stopped and is back', () => {
  const review = { start: '2026-12-14', days: 7, rows: [] } as ReviewWeek;
  const row = (lastActivity: string) => ({ lastActivity }) as ReviewRow;
  it('is told apart from one still away', () => {
    expect(cameBack(row('2026-12-22'), review)).toBe(true);
    expect(cameBack(row('2026-12-20'), review)).toBe(false);
    const empty = { reason: 'FEW_FOOD_DAYS', level: 'RED', value: 7 } as const;
    expect(reasonText(empty, true)).toMatch('ya ha vuelto');
    expect(reasonText({ ...empty, value: 5 }, true)).not.toMatch('vuelto');
  });
});

it('counts at least a minute, and never hides a session that ends before it starts', () => {
  expect(sessionMinutes(1_000, 1_000)).toBe(1);
  expect(sessionMinutes(100_000, 1_000)).toBeLessThan(0);
});

it('takes whole grams up to a kilo per macro', () => {
  expect(['0', '1000'].every(macroFits)).toBe(true);
  expect(['1001', '-1', '2.5'].some(macroFits)).toBe(false);
});
