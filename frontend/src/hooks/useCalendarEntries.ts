import { getMondayStr } from '../utils/trackingHelpers';
import { usePendingWrites, type PendingWrite } from '../lib/pendingWrites';
import { useMemo } from 'react';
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
  const query = useQuery(weeklyMetricQuery(metric));
  const waiting = usePendingWrites();
  const data = useMemo(() => {
    const weeks = withWaiting(query.data, metric, waiting);
    return weeks && toEntries(weeks);
  }, [query.data, metric, waiting]);
  return { ...query, data };
}

/** The weeks with what is still waiting for a network: it is written down, so it counts. */
export function withWaiting(
  weeks: WeekSummary[] | undefined,
  metric: WeeklyMetric,
  waiting: PendingWrite[],
): WeekSummary[] | undefined {
  if (metric === 'meals') return weeks;
  const url = metric === 'weight' ? '/weights' : '/steps';
  return waiting
    .filter((item) => item.url === url)
    .reduce((list, { body }) => withDayValue(list, String(body.date), Number(body[metric])), weeks);
}

/** Pone (o quita, con null) el valor de un día en las semanas guardadas en caché. */
export function withDayValue(
  weeks: WeekSummary[] | undefined,
  date: string,
  value: number | null,
): WeekSummary[] | undefined {
  if (!weeks) return weeks;
  // The first figure of a week that was not there yet.
  const monday = getMondayStr(new Date(`${date}T00:00:00`));
  if (value !== null && !weeks.some((week) => week.weekStart === monday)) {
    const days = Array.from({ length: 7 }, (_, i) =>
      addDaysToDateString(monday, i) === date ? value : null,
    );
    return [...weeks, { weekStart: monday, average: value, delta: null, entries: 1, days }].sort(
      (a, b) => a.weekStart.localeCompare(b.weekStart),
    );
  }
  return weeks.map((week) => {
    const index = week.days.findIndex((_, i) => addDaysToDateString(week.weekStart, i) === date);
    if (index < 0) return week;
    const days = [...week.days];
    days[index] = value;
    return { ...week, days };
  });
}
