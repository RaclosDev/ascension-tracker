import { describe, expect, it } from 'vitest';
import { dueLabel, isDueInWeek, type CoachFollowup } from './coachSchedule';

const WEEK = '2026-12-21';
const followup = (over: Partial<CoachFollowup>, paused = false): CoachFollowup => ({
  schedule: { day: 7, time: '18:00', timeZone: 'Europe/Madrid', paused },
  startedAt: '2026-09-22T09:00:00Z',
  nextDueAt: '2026-12-27T17:00:00Z',
  ...over,
});

describe('isDueInWeek', () => {
  it('is pending in the week it is due', () => {
    expect(isDueInWeek(followup({}), WEEK)).toBe(true);
  });
  it('waits for the first one: joined this week, it is due the next', () => {
    const joined = { startedAt: '2026-12-22T10:00:00Z', nextDueAt: '2027-01-03T17:00:00Z' };
    expect(isDueInWeek(followup(joined), WEEK)).toBe(false);
    expect(isDueInWeek(followup({ ...joined, nextDueAt: null }), WEEK)).toBe(false);
  });
  it('stays pending on Sunday night, once the date given is already the next one', () => {
    expect(isDueInWeek(followup({ nextDueAt: '2027-01-03T17:00:00Z' }), WEEK)).toBe(true);
  });
  it('asks for nothing while paused, and keeps asking when the day is not confirmed', () => {
    expect(isDueInWeek(followup({ nextDueAt: null }, true), WEEK)).toBe(false);
    expect(isDueInWeek(followup({ nextDueAt: null }), WEEK)).toBe(true);
    expect(isDueInWeek(undefined, WEEK)).toBe(true);
  });
});

describe('dueLabel', () => {
  const next = { nextDueAt: '2027-01-03T17:00:00Z' };
  it.each([
    ['before its time', followup({}), /^Envíalo antes del 27 dic/],
    ['once it has gone by, still this week', followup(next), /^Pendiente desde el 27 dic/],
    [
      'the first one',
      followup({ ...next, startedAt: '2026-12-22T10:00:00Z' }),
      /^Envíalo antes del 3 ene/,
    ],
    ['without a day', followup({ nextDueAt: null }), /^$/],
  ])('%s', (_, given, text) => {
    expect(dueLabel(given, WEEK)).toMatch(text);
  });
});
