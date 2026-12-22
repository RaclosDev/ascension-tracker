import { describe, expect, it } from 'vitest';
import { firstFreeMonday } from './assignMany';
import type { Block } from './blocks';
import type { ProgramAssignment } from './coachPrograms';

const today = new Date('2026-12-22T12:00:00');
const plan = (startDate: string, weeks: number, extra = {}) =>
  ({ startDate, weeks, status: 'ACTIVE', effectiveUntil: null, ...extra }) as ProgramAssignment;
const written = (weekStart: string, days: number, version = 1, privateNotes = '') => ({
  weekStart,
  version,
  content: { privateNotes, program: { days: Array.from({ length: days }) } },
});
const block = (...weeks: ReturnType<typeof written>[]) =>
  ({ block: null, weeks }) as unknown as Block;

describe('firstFreeMonday', () => {
  it('is next Monday when nothing is planned', () => {
    expect(firstFreeMonday([], block(), today)).toBe('2026-12-28');
    expect(firstFreeMonday([plan('2026-12-28', 4, { status: 'ENDED' })], block(), today)).toBe(
      '2026-12-28',
    );
  });
  it('goes after the running plan, or where it was cut short', () => {
    expect(firstFreeMonday([plan('2026-12-22', 3)], block(), today)).toBe('2027-01-11');
    expect(
      firstFreeMonday([plan('2026-12-21', 6, { effectiveUntil: '2026-12-30' })], block(), today),
    ).toBe('2027-01-04');
  });
  it('goes after weeks written by hand, sent or not, but not after empty ones', () => {
    expect(
      firstFreeMonday([], block(written('2026-12-28', 2), written('2027-01-11', 0)), today),
    ).toBe('2027-01-04');
    expect(firstFreeMonday([], block(written('2027-01-04', 0, 1, 'apunte')), today)).toBe(
      '2027-01-11',
    );
  });
});
