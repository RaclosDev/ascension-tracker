import { useQuery } from '@tanstack/react-query';
import { useUnconfirmedFood, useWithoutUndone } from '../lib/nutrition/logFood';
import { todayNutritionQuery } from '../lib/queries';
import { useLocalToday } from './use-local-today';

/** Today's kcal and target, with what the server has not confirmed yet. */
export function useTodayFood(enabled = true) {
  const date = useLocalToday();
  const { data } = useQuery({ ...todayNutritionQuery(date), enabled });
  const saved = useWithoutUndone(data?.foods);
  const unconfirmed = useUnconfirmedFood(date, saved);
  if (!data) return data;
  const sum = (foods: { kcal: number }[] = []) =>
    foods.reduce((total, food) => total + (Number(food.kcal) || 0), 0);
  const gone = saved === data.foods ? 0 : sum(data.foods) - sum(saved);
  return { ...data, eaten: Math.round(data.eaten + sum(unconfirmed) - gone) };
}
