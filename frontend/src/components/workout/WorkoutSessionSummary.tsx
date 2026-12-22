import type { CompletedWorkout, Exercise } from '../../lib/workout/types';
import {
  completedSets,
  formatDay,
  formatSessionLength,
  formatVolume,
  formatVariant,
  sessionVolume,
} from '../../lib/workout/format';
import { ExerciseThumbs } from './ExerciseThumbs';
import { capitalizeFirst } from '../../utils/dateHelper';
import '../../styles/workout-session-summary.css';

export function WorkoutSessionStats({ workout }: { workout: CompletedWorkout }) {
  return (
    <dl className="workout-session-stats">
      <div>
        <dt>Volumen</dt>
        <dd>{formatVolume(sessionVolume(workout.exercises))}</dd>
      </div>
      <div>
        <dt>Series</dt>
        <dd>
          {completedSets(workout.exercises)}
          <small>{completedSets(workout.exercises) === 1 ? ' serie' : ' series'}</small>
        </dd>
      </div>
      <div>
        <dt>Tiempo</dt>
        <dd>{formatSessionLength(workout.finishedAt - workout.startedAt)}</dd>
      </div>
    </dl>
  );
}

export function WorkoutSessionSummary({
  workout,
  catalog,
}: {
  workout: CompletedWorkout;
  catalog: Map<string, Exercise>;
}) {
  // What was really done; a session with nothing ticked still shows what it had.
  const done = workout.exercises.filter((e) => e.sets.some((s) => s.completed));
  const shown = done.length ? done : workout.exercises;
  const names = shown.map((exercise) => {
    const name = catalog.get(exercise.exerciseId)?.name ?? 'Ejercicio';
    const variant = formatVariant(exercise.variant);
    return variant ? `${name} ${variant}` : name;
  });
  return (
    <div className="workout-session-summary">
      <h3>{workout.name || 'Entrenamiento'}</h3>
      <p className="workout-session-date">{capitalizeFirst(formatDay(workout.finishedAt))}</p>
      <WorkoutSessionStats workout={workout} />
      <div className="workout-session-exercises">
        <span className="sr-only">{names.join(' · ')}</span>
        <ExerciseThumbs ids={shown.map((e) => e.exerciseId)} max={6} />
      </div>
    </div>
  );
}
