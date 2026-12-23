import '../../styles/food-sheet.css';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../../api/client';
import type { FoodLog, Meal } from '../../types/api';
import { addDaysToDateString, capitalizeFirst, isTodayLocal } from '../../utils/dateHelper';
import { formatNumber } from '../../utils/formatNumber';
import { belongsToMeal } from '../../utils/mealGroups';
import { logName } from '../../utils/nutritionHelpers';
import { FoodSheet } from '../food/FoodSheet';
import { QueryErrorNotice } from '../QueryErrorNotice';
import { Skeleton } from '../ui/skeleton';

/** «Lunes 21 dic». */
const dayName = (date: string) =>
  capitalizeFirst(
    new Date(`${date}T12:00:00`)
      .toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'short' })
      .replace(',', ''),
  );

/** What this meal had on each of the seven days before, to bring one of them. */
export function CopyDaySheet({
  date,
  meal,
  mealIndex,
  onCopy,
  onClose,
}: {
  date: string;
  meal: Meal;
  mealIndex: number;
  onCopy: (source: string) => void;
  onClose: () => void;
}) {
  const from = addDaysToDateString(date, -7);
  const to = addDaysToDateString(date, -1);
  const { data, isError, isFetching, isPaused, refetch } = useQuery({
    queryKey: ['nutrition', 'days-before', date],
    queryFn: async ({ signal }) =>
      (await api.get<FoodLog[]>(`/nutrition/logs/range?from=${from}&to=${to}`, { signal })).data,
    // Yesterday may have been put right a moment ago.
    staleTime: 0,
  });
  const days = useMemo(() => {
    const byDay = new Map<string, FoodLog[]>();
    for (const log of data ?? [])
      if (log.date && belongsToMeal(log, meal, mealIndex))
        byDay.set(log.date, [...(byDay.get(log.date) ?? []), log]);
    return [...byDay];
  }, [data, meal, mealIndex]);
  const [chosen, setChosen] = useState<string>();
  const source = days.some(([day]) => day === chosen) ? chosen : days[0]?.[0];

  return (
    <FoodSheet
      title={`Copiar en ${meal.name}${isTodayLocal(date) ? '' : ` · ${dayName(date)}`}`}
      onClose={onClose}
      // Opened from the food search, which is no longer there.
      returnFocus={() => document.querySelector<HTMLElement>(`[data-copy-meal="${mealIndex}"]`)}
      footer={
        source ? (
          <button type="button" className="btn btn-primary" onClick={() => onCopy(source)}>
            Copiar
          </button>
        ) : undefined
      }
    >
      {!data && (isError || isPaused) ? (
        <QueryErrorNotice retry={refetch} pending={isFetching} />
      ) : !data ? (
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
                {formatNumber(logs.reduce((sum, log) => sum + (Number(log.kcal) || 0), 0))} kcal
              </span>
              <small>{logs.map((log) => logName(log.product, meal.name)).join(', ')}</small>
            </label>
          ))}
        </fieldset>
      )}
    </FoodSheet>
  );
}
