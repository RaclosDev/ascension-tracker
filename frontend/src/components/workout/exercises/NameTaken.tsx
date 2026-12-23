import { useMemo } from 'react';
import { normalizeString } from '@/lib/workout/format';
import { useExerciseMap } from '@/lib/workout/use-exercise-map';

const bare = (name: string) => normalizeString(name).trim().replace(/\s+/g, ' ');

/** Whose exercise already has that name: two of their own alike are not made, the catalogue's is only said. */
export function useNameTaken(name: string, except?: string): 'own' | 'catalog' | null {
  const map = useExerciseMap();
  const names = useMemo(() => {
    const all = new Map<string, 'own' | 'catalog'>();
    for (const [id, exercise] of map) {
      const key = bare(exercise.name);
      if (id !== except && all.get(key) !== 'own')
        all.set(key, exercise.custom ? 'own' : 'catalog');
    }
    return all;
  }, [map, except]);
  return names.get(bare(name)) ?? null;
}

/** Said while naming an exercise that is already in the list: two alike split its history. */
export function NameTaken({ name, except }: { name: string; except?: string }) {
  return useNameTaken(name, except) ? (
    <p role="status" className="m-0 text-sm text-muted-foreground">
      Ya tienes un ejercicio con ese nombre.
    </p>
  ) : null;
}
