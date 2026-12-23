import { shownDiff } from '../utils/trackingHelpers';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import type { WeekSummary, WeightEntry } from '../types/api';

const shortDay = (isoDate: string) =>
  format(new Date(isoDate + 'T00:00:00'), 'd MMM', { locale: es });

/** Points for the weight evolution chart, shared by the dashboard and the coach's client view. */
export const toWeightChartData = (weights: WeightEntry[]) =>
  weights.map((w) => ({ date: w.date, weight: w.weight, label: shortDay(w.date) }));

/** Weekly change bars: green when the average went down, red when it went up. */
export const toWeeklyDeltaData = <T extends Pick<WeekSummary, 'weekStart' | 'average' | 'delta'>>(
  weeks: T[],
) =>
  weeks
    .filter((w): w is T & { delta: number } => w.delta !== null)
    .map((w) => ({
      date: w.weekStart,
      week: shortDay(w.weekStart),
      // The difference between the two means as they are read, like in Seguimiento.
      delta:
        w.average == null
          ? Math.round(w.delta * 10) / 10
          : shownDiff(w.average, w.average - w.delta),
      fill:
        w.delta <= 0
          ? 'var(--color-success-strong, rgba(52, 211, 153, 0.8))'
          : 'var(--color-fat-strong, rgba(248, 113, 113, 0.8))',
    }));
