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

/** Leaves the day as the server has it after changing a food, or deleting it (`now` null). */
export async function foodConfirmed(
  queryClient: QueryClient,
  { id, date }: Pick<FoodLog, 'id' | 'date'>,
  now: FoodLog | null,
) {
  const day = nutritionDayQuery(date).queryKey;
  const today = todayNutritionQuery(date).queryKey;
  // A read that left before the change would bring the old one back. With nothing read yet it goes on.
  await Promise.all(
    [day, today]
      .filter((queryKey) => queryClient.getQueryData(queryKey) !== undefined)
      .map((queryKey) => queryClient.cancelQueries({ queryKey })),
  );
  queryClient.setQueryData(
    day,
    (was) =>
      was && {
        ...was,
        foodLogs: was.foodLogs.flatMap((log) => (log.id !== id ? [log] : now ? [now] : [])),
      },
  );
  queryClient.setQueryData(today, (was) => {
    const before = was?.foods?.find((food) => food.id === id);
    if (!was?.foods || !before) return was;
    return {
      ...was,
      foods: was.foods.flatMap((food) => (food !== before ? [food] : now ? [now] : [])),
      eaten: Math.round(was.eaten - before.kcal + (now?.kcal ?? 0)),
    };
  });
}

/** Puts the foods just saved in their day at once, or takes them out, and reads the diary again behind them. */
export const foodSaved =
  (queryClient: QueryClient) =>
  async (foods: FoodLog[] = [], gone?: FoodLog) => {
    if (gone) await foodConfirmed(queryClient, gone, null);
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
