import type { WeightEntry } from '../types/api';
import { addDaysToDateString, getLocalDateString } from '../utils/dateHelper';

/** El lunes de la semana de una fecha yyyy-MM-dd. */
export function mondayOf(iso: string) {
  const day = new Date(`${iso}T00:00:00`);
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7));
  return getLocalDateString(day);
}

export interface WeightWeek {
  weekStart: string;
  average: number;
  /** Against the week just before, never one from before a gap. */
  delta: number | null;
}

/**
 * The weeks with a weigh-in, oldest first. The home reads its figures from the weigh-ins it already has,
 * with the server's own sums (WeightService), so no other request can hold it back.
 */
export function weightWeeks(weights: readonly WeightEntry[]): WeightWeek[] {
  const byWeek = new Map<string, number[]>();
  for (const { date, weight } of weights) {
    const monday = mondayOf(date);
    byWeek.set(monday, [...(byWeek.get(monday) ?? []), weight]);
  }
  const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
  return [...byWeek].map(([weekStart, values]) => {
    const average = mean(values);
    const before = byWeek.get(addDaysToDateString(weekStart, -7));
    return { weekStart, average, delta: before ? average - mean(before) : null };
  });
}

/** Kilos a week from the first week to the last; 0 with a single one. */
export function weeklyPace(weeks: readonly WeightWeek[]) {
  const [first, last] = [weeks[0], weeks.at(-1)];
  if (!first || !last || first === last) return 0;
  const days = (Date.parse(last.weekStart) - Date.parse(first.weekStart)) / 86_400_000;
  return (last.average - first.average) / (days / 7);
}

/** Days in a row with a weigh-in, up to today; without today's yet, up to yesterday. */
export function weighInStreak(weights: readonly WeightEntry[], today: string) {
  const days = new Set(weights.map((w) => w.date));
  let day = days.has(today) ? today : addDaysToDateString(today, -1);
  let streak = 0;
  for (; days.has(day); day = addDaysToDateString(day, -1)) streak++;
  return streak;
}
