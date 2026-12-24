import { queryOptions, useQuery } from '@tanstack/react-query';
import api from '../../api/client';
import { isUnavailable } from '../../lib/workout/api';
import { recentFood, UNNAMED_FOOD } from '../../utils/nutritionHelpers';
import type { FoodListsData, FoodLog, Recipe } from '../../types/api';

/** A recipe as one more food of the search, counted in servings. */
export const recipeAsFood = (r: Recipe) => ({
  ...r,
  brand: 'Receta',
  kcalPer100g: r.totalKcal, // Recipes use 100 units for one serving.
  servingSize: 100,
  servingLabel: 'ración',
  kcal: r.totalKcal,
  protein: r.totalProtein,
  carbs: r.totalCarbs,
  fat: r.totalFat,
  isRecipe: true,
});

const RECENT_FOODS = 20;

/** What the search of foods opens with. */
export const foodListsQuery = queryOptions<FoodListsData>({
  queryKey: ['foodLists'],
  queryFn: async ({ signal }) => {
    const [recentRes, savedRes, recipesRes] = await Promise.all([
      api.get<FoodListsData['recent']>('/nutrition/logs/recent', {
        params: { limit: RECENT_FOODS },
        signal,
      }),
      api.get<FoodListsData['saved']>('/nutrition/my-foods', { signal }),
      api.get<FoodListsData['recipes']>('/nutrition/recipes', { signal }),
    ]);
    return { recent: recentRes.data, saved: savedRes.data, recipes: recipesRes.data };
  },
});

/** What this meal usually has goes first, the most frequent before; the rest, by how lately. */
function usualFirst(logs: FoodLog[], meal: number): FoodLog[] {
  const times = (log: FoodLog) => log.timesByMeal?.[meal] ?? 0;
  return [...logs].sort((a, b) => times(b) - times(a));
}

export function useFoodSearchLists(isOpen: boolean | undefined, meal: number) {
  const query = useQuery({ ...foodListsQuery, enabled: !!isOpen });
  const { data: foodLists, isFetching, refetch } = query;
  const isError = query.isError || isUnavailable(query);
  // Kcal written down without a name are of that meal alone: nothing to pick again.
  const recentLogs = usualFirst(
    (foodLists?.recent || []).filter((log) => recentFood(log.product).name !== UNNAMED_FOOD),
    meal,
  );
  const mappedRecipes = (foodLists?.recipes || []).map(recipeAsFood);
  const savedFoods = [...(foodLists?.saved || []), ...mappedRecipes];
  return { recentLogs, savedFoods, isError, isFetching, refetch };
}
