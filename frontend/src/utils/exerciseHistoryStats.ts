import type { RecentSet, RecentWorkout } from '../lib/workout/types';
import { clockMinutes, formatVariant, missedLift } from '../lib/workout/format';
import type { DoseUnit } from '../lib/workout/hold';

export type HistorySet = Pick<RecentSet, 'weight' | 'reps' | 'distance' | 'duration'>;
/** What the exercise is best at: the figure of its record and of its curve. */
export type Measure = 'weight' | 'reps' | 'seconds' | 'distance' | 'time';

export function exerciseHistoryStats(
  exerciseId: string | undefined,
  history: RecentWorkout[],
  filterGrip: string,
  filterMachine: string,
  unit: DoseUnit = '',
) {
  if (!exerciseId) return null;

  let maxWeight = 0;
  let maxReps = 0;
  let maxDistance = 0;
  /** In minutes. */
  let maxTime = 0;
  const maxWeightPerRange = {
    '1-5': 0,
    '6-10': 0,
    '11-15': 0,
    '16+': 0,
  };
  const sessions: Array<{
    date: number;
    name: string;
    variant?: string;
    sets: HistorySet[];
  }> = [];

  for (const session of history) {
    const exDatas = session.exercises.filter((e: import('@/lib/workout/types').RecentExercise) => {
      if (e.exerciseId !== exerciseId) return false;
      if (filterGrip !== 'ALL' && e.variant?.grip !== filterGrip) return false;
      if (filterMachine !== 'ALL' && e.variant?.machine !== filterMachine) return false;
      return true;
    });

    for (const exData of exDatas) {
      const validSets = exData.sets.filter(
        (s: import('@/lib/workout/types').RecentSet) => s.completed,
      );
      if (validSets.length === 0) continue;

      const sessionSets: HistorySet[] = [];

      for (const set of validSets) {
        const w = Number.parseFloat(set.weight);
        const r = Number.parseFloat(set.reps);

        const { weight, reps, distance, duration } = set;
        sessionSets.push({ weight, reps, distance, duration });

        maxDistance = Math.max(maxDistance, Number(distance) || 0);
        maxTime = Math.max(maxTime, clockMinutes(duration) || 0);

        if (Number.isFinite(r) && r > maxReps) maxReps = r;
        if (Number.isFinite(w) && w > maxWeight && !missedLift(set)) {
          maxWeight = w;
        }

        if (Number.isFinite(w) && Number.isFinite(r)) {
          if (r >= 1 && r <= 5) maxWeightPerRange['1-5'] = Math.max(maxWeightPerRange['1-5'], w);
          else if (r >= 6 && r <= 10)
            maxWeightPerRange['6-10'] = Math.max(maxWeightPerRange['6-10'], w);
          else if (r >= 11 && r <= 15)
            maxWeightPerRange['11-15'] = Math.max(maxWeightPerRange['11-15'], w);
          else if (r >= 16) maxWeightPerRange['16+'] = Math.max(maxWeightPerRange['16+'], w);
        }
      }

      sessions.push({
        date: session.startedAt,
        name: session.name || 'Entrenamiento',
        variant: formatVariant(exData.variant),
        sets: sessionSets,
      });
    }
  }

  const run = maxDistance > 0 ? 'distance' : maxTime > 0 ? 'time' : null;
  const lift = maxWeight > 0 ? 'weight' : unit === 's' ? 'seconds' : 'reps';
  const measure: Measure = run && (unit === 'min' || (!maxWeight && !maxReps)) ? run : lift;

  return {
    measure,
    maxWeight,
    maxReps,
    maxDistance,
    maxTime,
    maxWeightPerRange,
    sessions: sessions.sort((a, b) => b.date - a.date),
  };
}
