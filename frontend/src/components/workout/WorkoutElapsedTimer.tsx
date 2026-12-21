import { useNow } from '@/hooks/use-now';
import { useWorkoutStore } from '@/lib/workout/store';
import { formatDuration } from '@/lib/workout/format';

export function WorkoutElapsedTimer() {
  // A saved workout being corrected has no clock running: it would count the days since it was done.
  const startedAt = useWorkoutStore((state) =>
    state.active?.editingId ? undefined : state.active?.startedAt,
  );
  const now = useNow(startedAt !== undefined, 500);
  if (startedAt === undefined) return null;
  return (
    <div
      className="active-workout-timer"
      style={{ pointerEvents: 'auto', minWidth: '48px', justifyContent: 'center' }}
    >
      <span className="active-workout-timer-dot" />
      <span className="active-workout-timer-text">{formatDuration(now - startedAt)}</span>
    </div>
  );
}
