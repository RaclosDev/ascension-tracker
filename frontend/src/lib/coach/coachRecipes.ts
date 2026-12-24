import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import api from '../../api/client';

/** Mirrors the backend CoachRecipeDtos: macros per serving, kcal derived as 4P + 4C + 9F. */
/** A food of a recipe: its grams in one serving and its macros per 100 g. */
export interface RecipeIngredient {
  name: string;
  grams: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface CoachRecipe {
  id: string;
  name: string;
  description: string | null;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  updatedAt: string;
  ingredients?: RecipeIngredient[];
}

export interface CoachRecipeRequest {
  name: string;
  description: string | null;
  protein: number;
  carbs: number;
  fat: number;
  ingredients: RecipeIngredient[];
  /** The version the edit started from. */
  updatedAt?: string;
}

export const recipeKcal = ({
  protein,
  carbs,
  fat,
}: Pick<CoachRecipe, 'protein' | 'carbs' | 'fat'>) => Math.round(4 * protein + 4 * carbs + 9 * fat);

/** «150 g · Pechuga de pollo», a line each: what the plan and the athlete read. */
export const ingredientLines = (ingredients: RecipeIngredient[]) =>
  ingredients.map((item) => `${String(item.grams).replace('.', ',')} g · ${item.name}`).join('\n');

/** What the coach wrote under the list of ingredients. */
export function preparationOf(recipe: CoachRecipe | null) {
  const text = recipe?.description ?? '';
  const lines = ingredientLines(recipe?.ingredients ?? []);
  return lines && text.startsWith(lines) ? text.slice(lines.length).trim() : text;
}

const key = ['coach', 'recipes'] as const;

export const useCoachRecipes = (enabled = true) =>
  useQuery({
    enabled,
    queryKey: key,
    queryFn: async () => (await api.get<CoachRecipe[]>('/coach/recipes')).data,
  });

export function useSaveRecipe() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, request }: { id: string | null; request: CoachRecipeRequest }) =>
      id
        ? (await api.put<CoachRecipe>(`/coach/recipes/${encodeURIComponent(id)}`, request)).data
        : (await api.post<CoachRecipe>('/coach/recipes', request)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key }),
    onError: (error) => {
      // Changed from another tab: the new version is brought to choose between the two.
      if (isAxiosError(error) && error.response?.status === 409)
        void queryClient.invalidateQueries({ queryKey: key });
    },
  });
}

export function useDeleteRecipe() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/coach/recipes/${encodeURIComponent(id)}`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}
