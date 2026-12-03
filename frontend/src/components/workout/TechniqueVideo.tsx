import type { WorkoutExercise } from '@/lib/workout/types';

const safeVideoUrl = (value?: string | null) => {
  try {
    const url = new URL(value ?? '');
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
};
/** A technique video saved with an older workout; athletes no longer add new ones. */
export function TechniqueVideoLink({ exercise }: { exercise: WorkoutExercise }) {
  const url = safeVideoUrl(exercise.videoUrl);
  return url ? (
    <p className="my-2 text-sm">
      <a className="underline" href={url} target="_blank" rel="noreferrer">
        Ver vídeo técnico{exercise.videoSet ? ` · serie ${exercise.videoSet}` : ''}
        {exercise.videoSeconds != null ? ` · segundo ${exercise.videoSeconds}` : ''}
      </a>
    </p>
  ) : null;
}
