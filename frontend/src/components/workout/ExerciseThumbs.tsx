import { useState } from 'react';
import { Dumbbell } from 'lucide-react';
import { exerciseThumb } from '@/lib/workout/exerciseThumb';
import { useExerciseMap } from '@/lib/workout/use-exercise-map';
import '@/styles/exercise-thumbs.css';

/** The still of an exercise; a dumbbell when it has none or it does not arrive. */
export function ExerciseThumb({ src }: { src?: string | null }) {
  const [failed, setFailed] = useState(false);
  const url = exerciseThumb(src);
  return (
    <span className="ex-thumb" aria-hidden="true">
      {url && !failed ? (
        <img src={url} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />
      ) : (
        <Dumbbell size={18} />
      )}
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
