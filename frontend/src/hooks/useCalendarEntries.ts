import { withDayValue } from '../utils/trackingHelpers';
import { useBodyWrites, type BodyWrite } from '../lib/bodyWrites';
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
  const waiting = useBodyWrites();
  const data = useMemo(() => {
    const weeks = withWaiting(query.data, metric, waiting);
    return weeks && toEntries(weeks);
  }, [query.data, metric, waiting]);
  return { ...query, data };
}

/** The weeks with what the server has not confirmed yet: it is written down, so it counts. */
export function withWaiting(
  weeks: WeekSummary[] | undefined,
  metric: WeeklyMetric,
  waiting: BodyWrite[],
): WeekSummary[] | undefined {
  return waiting
    .filter((item) => item.metric === metric)
    .reduce((list, item) => withDayValue(list, item.date, item.value, item.metric), weeks);
}
