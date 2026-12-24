import type { WeekSummary } from '../types/api';
import { WeekData, WeeklyMetricResponse } from '../types/tracking';
import { addDaysToDateString, getLocalDateString } from './dateHelper';

export const DAY_NAMES = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
export const WEIGHT_DELTAS = [-0.5, -0.1, 0.1, 0.5];
export const STEPS_DELTAS = [-1000, -100, 100, 1000];

/**
 * Body weight to read, a weigh-in or a week's average: always one decimal, with a comma, so it never
 * reads like the thousands dot of steps and kcal (9.230).
 */
export const formatBodyAverage = (w: number) =>
  (Math.round(w * 10) / 10 || 0).toFixed(1).replace('.', ',');

/** El cambio entre dos pesos tal y como se leen (72,4 − 72,3 = 0,1), no entre sus decimales ocultos. */
export const shownDiff = (now: number, before: number) =>
  (Math.round(now * 10) - Math.round(before * 10)) / 10;

export function getMondayStr(date: Date = new Date()): string {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const dayStr = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${dayStr}`;
}

export function mergeWeeksData(
  weightsData: WeeklyMetricResponse[] = [],
  stepsData: WeeklyMetricResponse[] = [],
  caloriesData: WeeklyMetricResponse[] = [],
): WeekData[] {
  const weeksMap = new Map<string, WeekData>();

  const mergeIntoWeeks = (
    resData: WeeklyMetricResponse[],
    type: 'weight' | 'steps' | 'calories',
  ) => {
    if (!resData || !Array.isArray(resData)) return;
    resData.forEach((week) => {
      if (!week || !week.weekStart) return;
      if (!weeksMap.has(week.weekStart)) {
        weeksMap.set(week.weekStart, {
          weekStart: week.weekStart,
          averageWeight: null,
          deltaWeight: null,
          averageSteps: null,
          deltaSteps: null,
          averageCalories: null,
          deltaCalories: null,
          days: Array(7)
            .fill(null)
            .map(() => ({ weight: null, steps: null, calories: null })),
        });
      }
      const w = weeksMap.get(week.weekStart)!;

      if (type === 'weight') {
        w.averageWeight = week.average;
        // Between the averages as they are read, so 87,2 after 87,2 is never «−0,1».
        w.deltaWeight =
          week.average == null || week.delta == null
            ? week.delta
            : shownDiff(week.average, week.average - week.delta);
        if (Array.isArray(week.days)) {
          week.days.forEach((val: number | null, i: number) => {
            if (w.days[i]) w.days[i].weight = val;
          });
        }
      }
      if (type === 'steps') {
        w.averageSteps = week.average;
        w.deltaSteps = week.delta;
        if (Array.isArray(week.days)) {
          week.days.forEach((val: number | null, i: number) => {
            if (w.days[i]) w.days[i].steps = val;
          });
        }
      }
      if (type === 'calories') {
        w.averageCalories = week.average;
        w.deltaCalories = week.delta;
        if (Array.isArray(week.days)) {
          week.days.forEach((val: number | null, i: number) => {
            if (w.days[i]) w.days[i].calories = val;
          });
        }
      }
    });
  };

  mergeIntoWeeks(weightsData, 'weight');
  mergeIntoWeeks(stepsData, 'steps');
  mergeIntoWeeks(caloriesData, 'calories');

  return Array.from(weeksMap.values()).sort((a, b) => a.weekStart.localeCompare(b.weekStart));
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** The mean of a week as the server takes it: today's steps are left out, the day is not over. */
function weekMean({ weekStart, days }: WeekSummary, metric: 'weight' | 'steps') {
  const today = getLocalDateString();
  const counted = days.filter(
    (value, i): value is number =>
      value !== null && (metric === 'weight' || addDaysToDateString(weekStart, i) !== today),
  );
  return {
    entries: counted.length,
    mean: counted.length ? counted.reduce((sum, v) => sum + v, 0) / counted.length : null,
  };
}

/** The sums of the changed week, and the change of the one after it, which is measured against it. */
function withSums(weeks: WeekSummary[], monday: string, metric: 'weight' | 'steps') {
  const next = addDaysToDateString(monday, 7);
  return weeks.map((week) => {
    if (week.weekStart !== monday && week.weekStart !== next) return week;
    const { mean, entries } = weekMean(week, metric);
    const previous = weeks.find((w) => w.weekStart === addDaysToDateString(week.weekStart, -7));
    const before = previous ? weekMean(previous, metric).mean : null;
    return {
      ...week,
      average: mean === null ? null : round2(mean),
      delta: mean === null || before === null ? null : round2(mean - before),
      entries,
    };
  });
}

/** Pone (o quita, con null) el valor de un día en las semanas guardadas en caché, y rehace sus medias. */
export function withDayValue(
  weeks: WeekSummary[] | undefined,
  date: string,
  value: number | null,
  metric: 'weight' | 'steps',
): WeekSummary[] | undefined {
  if (!weeks) return weeks;
  // The first figure of a week that was not there yet.
  const monday = getMondayStr(new Date(`${date}T00:00:00`));
  if (value !== null && !weeks.some((week) => week.weekStart === monday)) {
    const days = Array.from({ length: 7 }, (_, i) =>
      addDaysToDateString(monday, i) === date ? value : null,
    );
    const added = { weekStart: monday, average: null, delta: null, entries: 0, days };
    return withSums(
      [...weeks, added].sort((a, b) => a.weekStart.localeCompare(b.weekStart)),
      monday,
      metric,
    );
  }
  const changed = weeks.map((week) => {
    const index = week.days.findIndex((_, i) => addDaysToDateString(week.weekStart, i) === date);
    if (index < 0) return week;
    const days = [...week.days];
    days[index] = value;
    return { ...week, days };
  });
  return withSums(changed, monday, metric);
}
