import { useQuery } from '@tanstack/react-query';
import type { WeekSummary } from '../types/api';
import { addDaysToDateString } from '../utils/dateHelper';
import { weeklyMetricQuery, type WeeklyMetric } from '../lib/queries';

const toEntries = (weeks: WeekSummary[]) => {
  const entries = new Map<string, number>();
  for (const week of weeks) {
    week.days.forEach((value, index) => {
      if (value !== null) entries.set(addDaysToDateString(week.weekStart, index), value);
    });
  }
  return entries;
};

/** Los valores por día de una métrica. Comparte caché con Seguimiento y con el Inicio. */
export function useCalendarEntries(metric: WeeklyMetric) {
  return useQuery({ ...weeklyMetricQuery(metric), select: toEntries });
}

/** Pone (o quita, con null) el valor de un día en las semanas guardadas en caché. */
export function withDayValue(
  weeks: WeekSummary[] | undefined,
  date: string,
  value: number | null,
): WeekSummary[] | undefined {
  if (!weeks) return weeks;
  return weeks.map((week) => {
    const index = week.days.findIndex((_, i) => addDaysToDateString(week.weekStart, i) === date);
    if (index < 0) return week;
    const days = [...week.days];
    days[index] = value;
    return { ...week, days };
  });
}
