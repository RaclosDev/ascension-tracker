import { describe, expect, it } from 'vitest';
import { firstFreeMonday } from './assignMany';
import type { ProgramAssignment } from './coachPrograms';
import type { SavedWeek } from './weeks';

const today = new Date('2026-12-22T12:00:00');
const plan = (startDate: string, weeks: number, extra = {}) =>
  ({ startDate, weeks, status: 'ACTIVE', effectiveUntil: null, ...extra }) as ProgramAssignment;
const written = (weekStart: string, days: number, version = 1, privateNotes = '') => ({
  weekStart,
  version,
  content: { privateNotes, program: { days: Array.from({ length: days }) } },
});
const block = (...weeks: ReturnType<typeof written>[]) => weeks as unknown as SavedWeek[];

describe('firstFreeMonday', () => {
  it('is next Monday when nothing is planned', () => {
    expect(firstFreeMonday([], block(), 1, today)).toBe('2026-12-28');
    expect(firstFreeMonday([plan('2026-12-28', 4, { status: 'ENDED' })], block(), 1, today)).toBe(
      '2026-12-28',
    );
  });
  it('goes after the running plan, or where it was cut short', () => {
    expect(firstFreeMonday([plan('2026-12-22', 3)], block(), 1, today)).toBe('2027-01-11');
    expect(
      firstFreeMonday([plan('2026-12-21', 6, { effectiveUntil: '2026-12-30' })], block(), 1, today),
    ).toBe('2027-01-04');
  });
  it('goes after weeks written by hand, sent or not, but not after empty ones', () => {
    expect(
      firstFreeMonday([], block(written('2026-12-28', 2), written('2027-01-11', 0)), 1, today),
    ).toBe('2027-01-04');
    expect(firstFreeMonday([], block(written('2026-12-28', 0, 1, 'apunte')), 1, today)).toBe(
      '2027-01-04',
    );
  });
  it('uses a gap between two blocks only when what is given fits in it', () => {
    const plans = [plan('2026-12-28', 1), plan('2027-01-18', 1)];
    expect(firstFreeMonday(plans, block(), 2, today)).toBe('2027-01-04');
    expect(firstFreeMonday(plans, block(), 3, today)).toBe('2027-01-25');
  });
});
