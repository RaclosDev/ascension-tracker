import { useQuery } from '@tanstack/react-query';
import { useUnconfirmedFood } from '../lib/nutrition/logFood';
import { todayNutritionQuery } from '../lib/queries';
import { useLocalToday } from './use-local-today';

/** Today's kcal and target, with what the server has not confirmed yet. */
export function useTodayFood(enabled = true) {
  const date = useLocalToday();
  const { data } = useQuery({ ...todayNutritionQuery(date), enabled });
  const unconfirmed = useUnconfirmedFood(date);
  if (!data) return data;
  const kept = unconfirmed.reduce((sum, log) => sum + (Number(log.kcal) || 0), 0);
  return { ...data, eaten: Math.round(data.eaten + kept) };
}
