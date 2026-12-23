import { ExerciseStill } from './ExerciseStill';
import { useExerciseMap } from '@/lib/workout/use-exercise-map';
import '@/styles/exercise-thumbs.css';

/** The still of an exercise; a dumbbell when it has none or it does not arrive. */
export function ExerciseThumb({ src }: { src?: string | null }) {
  return (
    <span className="ex-thumb" aria-hidden="true">
      <ExerciseStill src={src} />
    </span>
  );
}

/** A session at a glance: its exercises as pictures, instead of a line of names. */
export function ExerciseThumbs({ ids, max = 5 }: { ids: string[]; max?: number }) {
  const catalog = useExerciseMap();
  const rest = ids.length > max ? ids.length - (max - 1) : 0;
  return (
    <span className="ex-thumbs" aria-hidden="true">
      {ids.slice(0, rest ? max - 1 : max).map((id, i) => (
        <ExerciseThumb key={i} src={catalog.get(id)?.gifUrl} />
      ))}
      {rest > 0 && <span className="ex-thumb ex-thumb-more">+{rest}</span>}
    </span>
  );
}
