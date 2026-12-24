import '../../styles/food-sheet.css';
import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../../api/client';
import type { FoodLog, Meal } from '../../types/api';
import { addDaysToDateString, capitalizeFirst, isTodayLocal } from '../../utils/dateHelper';
import { nutritionDayQuery } from '../../lib/queries';
import { formatNumber } from '../../utils/formatNumber';
import { belongsToMeal } from '../../utils/mealGroups';
import { logName } from '../../utils/nutritionHelpers';
import { FoodSheet } from '../food/FoodSheet';
import { QueryErrorNotice } from '../QueryErrorNotice';
import { SegmentedControl } from '../ui/segmented-control';
import { Skeleton } from '../ui/skeleton';

/** «Lunes 21 dic». */
const dayName = (date: string) =>
  capitalizeFirst(
    new Date(`${date}T12:00:00`)
      .toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'short' })
      .replace(',', ''),
  );

/** What this meal, or the whole day, had on each of the seven days before, to bring one of them. */
export function CopyDaySheet({
  date,
  meals,
  mealIndex,
  onCopy,
  onClose,
}: {
  date: string;
  meals: Meal[];
  mealIndex: number;
  onCopy: (source: string, whole: boolean) => void;
  onClose: () => void;
}) {
  const meal = meals[mealIndex];
  const [whole, setWhole] = useState(false);
  const from = addDaysToDateString(date, -7);
  const to = addDaysToDateString(date, -1);
  const queryClient = useQueryClient();
  const {
    data: week,
    isError,
    isFetching,
    isPaused,
    refetch,
  } = useQuery({
    queryKey: ['nutrition', 'days-before', date],
    queryFn: async ({ signal }) =>
      (await api.get<FoodLog[]>(`/nutrition/logs/range?from=${from}&to=${to}`, { signal })).data,
    // Yesterday may have been put right a moment ago.
    staleTime: 0,
  });
  const unread = !week && (isError || isPaused);
  // Without a network, the days already seen in the diary can be copied all the same.
  const data = useMemo(() => {
    if (!unread) return week;
    const seen = [1, 2, 3, 4, 5, 6, 7].flatMap(
      (ago) =>
        queryClient.getQueryData(nutritionDayQuery(addDaysToDateString(date, -ago)).queryKey)
          ?.foodLogs ?? [],
    );
    return seen.length ? seen : undefined;
  }, [unread, week, queryClient, date]);
  const days = useMemo(() => {
    const byDay = new Map<string, { log: FoodLog; at: number }[]>();
    for (const log of data ?? []) {
      const at = meals.findIndex((one, index) => belongsToMeal(log, one, index));
      if (log.date && (whole ? at >= 0 : at === mealIndex))
        byDay.set(log.date, [...(byDay.get(log.date) ?? []), { log, at }]);
    }
    // Read as the day went.
    return [...byDay].map(([day, logs]) => [day, logs.sort((a, b) => a.at - b.at)] as const);
  }, [data, meals, mealIndex, whole]);
  const [chosen, setChosen] = useState<string>();
  const source = days.some(([day]) => day === chosen) ? chosen : days[0]?.[0];

  return (
    <FoodSheet
      title={`${whole ? 'Copiar todo el día' : `Copiar en ${meal.name}`}${isTodayLocal(date) ? '' : ` · ${dayName(date)}`}`}
      onClose={onClose}
      // Opened from the food search, which is no longer there.
      returnFocus={() => document.querySelector<HTMLElement>(`[data-copy-meal="${mealIndex}"]`)}
      footer={
        source ? (
          <button type="button" className="btn btn-primary" onClick={() => onCopy(source, whole)}>
            Copiar
          </button>
        ) : undefined
      }
    >
      {meals.length > 1 && (
        <SegmentedControl
          className="copy-scope"
          value={whole ? 'day' : 'meal'}
          onChange={(next) => setWhole(next === 'day')}
          options={[
            { value: 'meal', label: 'Esta comida' },
            { value: 'day', label: 'Todo el día' },
          ]}
        />
      )}
      {unread && <QueryErrorNotice retry={refetch} pending={isFetching} />}
      {unread && days.length === 0 ? null : !data ? (
        <div className="copy-days" aria-busy="true">
          {[1, 2, 3].map((n) => (
            <Skeleton key={n} className="h-[70px] w-full rounded-[14px]" />
          ))}
        </div>
      ) : days.length === 0 ? (
        <p className="food-results-none">Sin nada anotado en los últimos 7 días</p>
      ) : (
        <fieldset className="copy-days" aria-label="Día">
          {days.map(([day, logs]) => (
            <label key={day} className="copy-day">
              <input
                type="radio"
                name="copy-day"
                checked={day === source}
                onChange={() => setChosen(day)}
              />
              <strong>{dayName(day)}</strong>
              <span className="tabular-nums">
                {formatNumber(logs.reduce((sum, { log }) => sum + (Number(log.kcal) || 0), 0))} kcal
              </span>
              <small>
                {logs.map(({ log, at }) => logName(log.product, meals[at].name)).join(', ')}
              </small>
            </label>
          ))}
        </fieldset>
      )}
    </FoodSheet>
  );
}
