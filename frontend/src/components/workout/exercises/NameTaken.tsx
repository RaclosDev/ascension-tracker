import { useMemo } from 'react';
import { normalizeString } from '@/lib/workout/format';
import { useExerciseMap } from '@/lib/workout/use-exercise-map';

const bare = (name: string) => normalizeString(name).trim().replace(/\s+/g, ' ');

/** Said while naming an exercise that is already in the list: two alike split its history. */
export function NameTaken({ name, except }: { name: string; except?: string }) {
  const map = useExerciseMap();
  const names = useMemo(() => {
    const all = new Map<string, string>();
    for (const [id, exercise] of map) if (id !== except) all.set(bare(exercise.name), id);
    return all;
  }, [map, except]);
  return bare(name) && names.has(bare(name)) ? (
    <p role="status" className="m-0 text-sm text-muted-foreground">
      Ya tienes un ejercicio con ese nombre.
    </p>
  ) : null;
}
