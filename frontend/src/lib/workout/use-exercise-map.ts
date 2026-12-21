import { useMemo } from 'react';
import { useCustomExercises, useWorkoutPreferences } from './api';
import { useExerciseCatalog } from './catalog-query';
import { getExerciseMap } from './exercises';

/** Every exercise by id, under the name the athlete gave it with «Renombrar». */
export function useExerciseMap() {
  const { data: catalog } = useExerciseCatalog();
  const { data: custom } = useCustomExercises();
  const aliases = useWorkoutPreferences().data?.exerciseAliases;
  return useMemo(() => {
    const map = getExerciseMap(custom, catalog);
    for (const [id, name] of Object.entries(aliases ?? {})) {
      const exercise = map.get(id);
      if (exercise && name) map.set(id, { ...exercise, name });
    }
    return map;
  }, [catalog, custom, aliases]);
}
