import { expect, it } from 'vitest';
import { monthSummary, monthWeight } from '../lib/workout/monthSummary';
import type { RecentWorkout } from '../lib/workout/types';

const session = (day: string, kg: string, id = 'banca', completed = true) => {
  const startedAt = new Date(`${day}T18:00:00`).getTime();
  return {
    id: day,
    startedAt,
    finishedAt: startedAt + 3_600_000,
    exercises: [{ exerciseId: id, sets: [{ weight: kg, reps: '5', completed }] }],
  } as unknown as RecentWorkout;
};
const now = new Date('2026-12-10T12:00:00');

it('measures the month under way against the same days of the last one', () => {
  const { own, before, beforeUntil } = monthSummary(
    [session('2026-12-02', '80'), session('2026-11-10', '70'), session('2026-11-11', '70')],
    now,
    now,
  );
  expect(own).toEqual({ count: 1, time: 3_600_000, volume: 400 });
  expect(before.count).toBe(1);
  expect(beforeUntil).toBe(10);
});

it('measures a finished month against the whole one before', () => {
  const { before, beforeUntil } = monthSummary(
    [session('2026-11-02', '80'), session('2026-10-31', '70')],
    new Date('2026-11-15T12:00:00'),
    now,
  );
  expect(before.count).toBe(1);
  expect(beforeUntil).toBeNull();
});

it('counts all of a shorter month on the last days of a longer one', () => {
  const end = new Date('2026-03-31T12:00:00');
  const { before, beforeUntil } = monthSummary([session('2026-02-28', '70')], end, end);
  expect(before.count).toBe(1);
  expect(beforeUntil).toBeNull();
});

it('tells what beat everything done before, once per exercise', () => {
  const { records } = monthSummary(
    [
      session('2026-12-02', '82.5'),
      session('2026-12-05', '85'),
      session('2026-12-06', '90', 'banca', false),
      session('2026-12-03', '60', 'remo'),
      session('2026-08-01', '80'),
    ],
    now,
    now,
  );
  expect(records).toEqual([{ exerciseId: 'banca', variant: undefined, kg: 85, before: 80 }]);
});

it('compares the weight with the last one of the month before, up to the same day', () => {
  const weights = [
    { date: '2026-12-09', weight: 79 },
    { date: '2026-11-28', weight: 80 },
    { date: '2026-12-01', weight: 79.8 },
  ];
  expect(monthWeight(weights, now)).toEqual({ last: 79, before: 80 });
  expect(monthWeight(weights, now, 10)).toEqual({ last: 79, before: null });
  expect(monthWeight(weights.slice(0, 1), now)).toEqual({ last: 79, before: null });
  expect(monthWeight(weights, new Date('2026-10-05T12:00:00'))).toBeNull();
});
