import { useDeferredValue, useState, useMemo } from 'react';
import { type Exercise, type MuscleGroup, type Equipment } from '@/lib/workout/types';
import { searchExercises } from '@/lib/workout/exerciseSearch';
import { BASE_EXERCISES, EXERCISE_CATALOG } from '@/lib/workout/exercises';

export type ExerciseTabFilter = 'basicos' | 'todos' | 'custom' | 'variantes';

export interface UseExerciseFiltersParams {
  customExercises: Exercise[];
  hiddenEquipments?: string[];
  aliases?: Record<string, string>;
  recentWorkouts?: Array<{
    exercises: Array<{ exerciseId: string; sets?: Array<{ completed?: boolean }> }>;
    startedAt: number;
  }>;
}

export interface UseExerciseFiltersReturn {
  query: string;
  setQuery: (q: string) => void;
  filter: ExerciseTabFilter;
  setFilter: (f: ExerciseTabFilter) => void;
  filterMuscle: MuscleGroup | 'ALL';
  setFilterMuscle: (m: MuscleGroup | 'ALL') => void;
  filterEquip: Equipment | 'ALL';
  setFilterEquip: (e: Equipment | 'ALL') => void;
  filteredExercises: Exercise[];
  lastUsedMap: Map<string, number>;
  usageCountMap: Map<string, number>;
  totalResults: number;
}

// Defaults kept stable: a new [] or {} each render would refilter the whole catalogue every time.
const NO_EQUIPMENT: NonNullable<UseExerciseFiltersParams['hiddenEquipments']> = [];
const NO_ALIASES: NonNullable<UseExerciseFiltersParams['aliases']> = {};
const NO_WORKOUTS: NonNullable<UseExerciseFiltersParams['recentWorkouts']> = [];

export function useExerciseFilters({
  customExercises,
  hiddenEquipments = NO_EQUIPMENT,
  aliases = NO_ALIASES,
  recentWorkouts = NO_WORKOUTS,
}: UseExerciseFiltersParams): UseExerciseFiltersReturn {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ExerciseTabFilter>('basicos');
  const [filterMuscle, setFilterMuscle] = useState<MuscleGroup | 'ALL'>('ALL');
  const [filterEquip, setFilterEquip] = useState<Equipment | 'ALL'>('ALL');
  // The box shows each key at once; the list follows in a render React can drop for the next key.
  const deferredQuery = useDeferredValue(query);

  // Memorización de uso y última fecha
  const { lastUsedMap, usageCountMap } = useMemo(() => {
    const lastUsed = new Map<string, number>();
    const usageCount = new Map<string, number>();

    for (const w of recentWorkouts) {
      for (const ex of w.exercises) {
        // Planned but never done: it does not count as a time.
        if (ex.sets && !ex.sets.some((set) => set.completed)) continue;
        const current = lastUsed.get(ex.exerciseId) || 0;
        if (w.startedAt > current) {
          lastUsed.set(ex.exerciseId, w.startedAt);
        }
        usageCount.set(ex.exerciseId, (usageCount.get(ex.exerciseId) || 0) + 1);
      }
    }

    return { lastUsedMap: lastUsed, usageCountMap: usageCount };
  }, [recentWorkouts]);

  // Searching from the basics looks everywhere, and the tabs say so.
  const everywhere = (text: string) => filter === 'basicos' && text.trim().length > 0;
  const searchingAll = everywhere(deferredQuery);

  // Selección de colección base según pestaña
  const sourceList = useMemo(() => {
    if (filter === 'custom') return customExercises;
    if (filter === 'basicos' && !searchingAll) return BASE_EXERCISES;
    // "Todos": their own, the basics and the catalogue (its rare entries stay out until searched).
    return [...customExercises, ...BASE_EXERCISES, ...EXERCISE_CATALOG];
  }, [filter, searchingAll, customExercises]);

  // Filtrado compuesto y ordenación por última fecha de uso
  const filteredExercises = useMemo(() => {
    const candidates = sourceList
      .filter((ex) => !hiddenEquipments.includes(ex.equipment))
      .filter((ex) => filterMuscle === 'ALL' || ex.muscle === filterMuscle)
      .filter((ex) => filterEquip === 'ALL' || ex.equipment === filterEquip);
    return searchExercises(candidates, deferredQuery, {
      aliases,
      tieBreak: (a, b) => (lastUsedMap.get(b.id) || 0) - (lastUsedMap.get(a.id) || 0),
    });
  }, [
    sourceList,
    hiddenEquipments,
    deferredQuery,
    aliases,
    filterMuscle,
    filterEquip,
    lastUsedMap,
  ]);

  return {
    query,
    setQuery,
    filter: everywhere(query) ? 'todos' : filter,
    setFilter,
    filterMuscle,
    setFilterMuscle,
    filterEquip,
    setFilterEquip,
    filteredExercises,
    lastUsedMap,
    usageCountMap,
    totalResults: filteredExercises.length,
  };
}
