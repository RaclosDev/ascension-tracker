import type { WorkoutExercise } from '@/lib/workout/types';
import '../../styles/workout-exercise-detail.css';

type Variant = WorkoutExercise['variant'];

export function WorkoutExerciseVariant({ variant }: { variant?: Variant }) {
  const grip = variant?.grip?.trim();
  const machine = variant?.machine?.trim();
  if (!grip && !machine) return null;

  return (
    <dl className="workout-exercise-detail-variant">
      {grip && (
        <div>
          <dt>Agarre</dt>
          <dd>{grip}</dd>
        </div>
      )}
      {machine && (
        <div>
          <dt>Máquina</dt>
          <dd>{machine}</dd>
        </div>
      )}
    </dl>
  );
}
