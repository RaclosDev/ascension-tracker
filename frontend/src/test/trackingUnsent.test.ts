import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { MyCoach } from '../lib/coach/api';
import type { WeekSummary } from '../types/api';
import { withDayValue } from '../utils/trackingHelpers';
import { withGoalInForce } from '../utils/weightGoal';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-24T09:00:00'));
});
afterEach(() => vi.useRealTimers());

const week = (weekStart: string, days: (number | null)[], average: number, delta: number | null) =>
  ({
    weekStart,
    days,
    average,
    delta,
    entries: days.filter((d) => d !== null).length,
  }) as WeekSummary;
const empty = [null, null, null, null, null];

it('a weight still to be sent counts in the mean of its week and in the change of the next', () => {
  const weeks = [
    week('2026-12-14', [80, 81, ...empty], 80.5, null),
    week('2026-12-21', [139.4, 139.93, ...empty], 139.67, 59.17),
  ];
  expect(withDayValue(weeks, '2026-12-22', 149.9, 'weight')?.[1]).toMatchObject({
    average: 144.65,
    delta: 64.15,
    entries: 2,
  });
  // The change comes from the means before rounding, as on the server.
  expect(withDayValue(weeks, '2026-12-15', null, 'weight')).toMatchObject([
    { average: 80, delta: null, entries: 1 },
    { average: 139.67, delta: 59.67 },
  ]);
});

it('the steps of today wait for the day to end, and those of yesterday count', () => {
  const weeks = [week('2026-12-21', [8000, null, 6000, null, null, null, null], 7000, null)];
  expect(withDayValue(weeks, '2026-12-24', 100, 'steps')?.[0].average).toBe(7000);
  expect(withDayValue(weeks, '2026-12-23', 9001, 'steps')?.[0].average).toBe(8500.5);
  expect(withDayValue([], '2026-12-24', 100, 'steps')?.[0]).toMatchObject({
    average: null,
    entries: 0,
  });
});

it('a week left without figures has no mean, and the next one no change', () => {
  const weeks = [
    week('2026-12-14', [80, null, ...empty], 80, null),
    week('2026-12-21', [79, null, ...empty], 79, -1),
  ];
  expect(withDayValue(weeks, '2026-12-14', null, 'weight')).toMatchObject([
    { average: null, delta: null, entries: 0 },
    { average: 79, delta: null },
  ]);
});

it("the coach's goal is the one in force, with its own start when there is one", () => {
  const own = { goalWeight: 78, startWeight: 84 };
  const coached = (goalWeight: number | null, goalStart: number | null) =>
    [{ setup: null }, { setup: { goalWeight, goalStart } }] as unknown as MyCoach[];
  expect(withGoalInForce(own, coached(84, 79.6))).toEqual({ goalWeight: 84, startWeight: 79.6 });
  expect(withGoalInForce(own, coached(70, null))).toEqual({ goalWeight: 70, startWeight: 84 });
  expect(withGoalInForce(own, coached(null, null))).toBe(own);
  expect(withGoalInForce(own)).toBe(own);
});
