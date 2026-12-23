import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSavedFood, useUnconfirmedFood } from '../lib/nutrition/logFood';
import { dayFood, nutritionDayQuery, todayNutritionQuery } from '../lib/queries';
import { useLocalToday } from './use-local-today';

/** Today's kcal and target, with what the server has not confirmed yet. */
export function useTodayFood(enabled = true) {
  const date = useLocalToday();
  const { data: summary } = useQuery({ ...todayNutritionQuery(date), enabled });
  // Without its own answer, as when the app opens offline, the diary of the day has the same figures.
  const { data: diary } = useQuery({ ...nutritionDayQuery(date), enabled: false });
  const data = useMemo(
    () => summary ?? (diary && dayFood(diary.foodLogs, diary.macros)),
    [summary, diary],
  );
  const saved = useSavedFood(data?.foods);
  const unconfirmed = useUnconfirmedFood(date, saved);
  if (!data) return data;
  const sum = (foods: { kcal: number }[] = []) =>
    foods.reduce((total, food) => total + (Number(food.kcal) || 0), 0);
  const gone = saved === data.foods ? 0 : sum(data.foods) - sum(saved);
  return { ...data, eaten: Math.round(data.eaten + sum(unconfirmed) - gone) };
}
