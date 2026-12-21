import { queryOptions, useQuery } from '@tanstack/react-query';
import { fetchExerciseCatalog } from './exercises';
import type { Exercise } from './types';

export const EXERCISE_CATALOG_QUERY_KEY = ['exercise-catalog'] as const;

export const exerciseCatalogQuery = queryOptions<Exercise[]>({
  queryKey: EXERCISE_CATALOG_QUERY_KEY,
  queryFn: fetchExerciseCatalog,
  // Sale de la caché del service worker: también sin red.
  networkMode: 'always',
  staleTime: Infinity,
  gcTime: Infinity,
});

export const useExerciseCatalog = () => useQuery(exerciseCatalogQuery);
