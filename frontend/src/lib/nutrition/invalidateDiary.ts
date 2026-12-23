import type { QueryClient } from '@tanstack/react-query';
import type { FoodLog } from '../../types/api';
import { nutritionDayQuery, todayNutritionQuery } from '../queries';

// Everything that shows food eaten, calories or the week's adherence. Prefix matching covers the
// per-date keys, e.g. ['nutrition', 'today-summary', date] or ['coaching', 'today', date].
const DIARY_KEYS: string[][] = [
  ['nutritionData'],
  ['nutrition'],
  ['coaching', 'today'],
  ['dashboard'],
  ['trackingWeeks'],
  // Los «recientes» y «Mis alimentos» del buscador: añadir comida o crear un alimento los cambia.
  ['foodLists'],
  ['myFoodsData'],
];

/** One place to refresh every view that depends on the food diary after logging, editing or deleting food. */
export async function invalidateDiary(queryClient: QueryClient) {
  // A day read ahead and still on its way left before this change: arriving, it would pass for fresh.
  await queryClient.cancelQueries({ queryKey: ['nutritionData'], type: 'inactive' });
  return Promise.all(DIARY_KEYS.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
}

/** Puts the foods just saved in their day at once, and reads the diary again behind them. */
export const foodSaved =
  (queryClient: QueryClient) =>
  (foods: FoodLog[] = []) => {
    for (const saved of foods) {
      if (saved.id == null) continue;
      queryClient.setQueryData(nutritionDayQuery(saved.date).queryKey, (day) =>
        day && !day.foodLogs.some((log) => log.id === saved.id)
          ? { ...day, foodLogs: [...day.foodLogs, saved] }
          : day,
      );
      queryClient.setQueryData(todayNutritionQuery(saved.date).queryKey, (day) =>
        day?.foods && !day.foods.some(({ id }) => id === saved.id)
          ? { ...day, foods: [...day.foods, saved], eaten: Math.round(day.eaten + saved.kcal) }
          : day,
      );
    }
    void invalidateDiary(queryClient);
  };
