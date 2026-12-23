import { useQuery } from '@tanstack/react-query';
import { usePendingWrites } from '../lib/pendingWrites';
import { todayNutritionQuery } from '../lib/queries';
import { useLocalToday } from './use-local-today';

/** Today's kcal and target, with what was written down without a network. */
export function useTodayFood(enabled = true) {
  const date = useLocalToday();
  const { data } = useQuery({ ...todayNutritionQuery(date), enabled });
  const waiting = usePendingWrites();
  if (!data) return data;
  const kept = waiting
    .filter(({ url, body }) => url === '/nutrition/logs' && body.date === date)
    .reduce((sum, { body }) => sum + (Number(body.kcal) || 0), 0);
  return { ...data, eaten: Math.round(data.eaten + kept) };
}
