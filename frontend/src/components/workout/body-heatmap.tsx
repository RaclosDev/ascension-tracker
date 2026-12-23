import { setDone } from '@/lib/workout/format';
import { useMemo, useState, useEffect } from 'react';
import Model, { IExerciseData, Muscle } from 'react-body-highlighter';
import type { Exercise, RecentWorkout } from '../../lib/workout/types';
import { getExerciseMap } from '../../lib/workout/exercises';

const MUSCLE_MAP: Record<string, Muscle[]> = {
  pecho: ['chest'],
  espalda_alta: ['upper-back', 'trapezius'],
  dorsales: ['upper-back'],
  lumbares: ['lower-back'],
  trapecios: ['trapezius'],
  cuadriceps: ['quadriceps'],
  femorales: ['hamstring'],
  gluteos: ['gluteal'],
  gemelos: ['calves'],
  abductores: ['gluteal'],
  aductores: ['abductors', 'adductor'],
  hombros: ['front-deltoids', 'back-deltoids'],
  biceps: ['biceps'],
  triceps: ['triceps'],
  antebrazos: ['forearm'],
  abdominales: ['abs', 'obliques'],
  cardio: [],
};

interface BodyHeatmapProps {
  history: RecentWorkout[];
  customExercises?: Exercise[];
  hideTitle?: boolean;
}

export function BodyHeatmap({
  history,
  customExercises = [],
  hideTitle = false,
}: BodyHeatmapProps) {
  const catalog = useMemo(() => getExerciseMap(customExercises), [customExercises]);

  const bodyData = useMemo(() => {
    // If history is just 1 item, we are showing a specific workout, so ignore the 7-day filter
    const now = Date.now();
    const oneWeekMs = 7 * 24 * 60 * 60 * 1000;
    const recentWorkouts =
      history.length === 1
        ? history
        : history.filter((w: RecentWorkout) => now - w.finishedAt <= oneWeekMs);

    const load = new Map<Muscle, number>();

    // Tally sets per muscle
    recentWorkouts.forEach((workout) => {
      workout.exercises.forEach((ex) => {
        const setsCount = ex.sets.filter(setDone).length;
        if (setsCount === 0) return;

        const dbEx = catalog.get(ex.exerciseId);
        if (!dbEx) return;

        const primaryMuscle = dbEx.muscle?.toLowerCase() || '';
        const synergists = dbEx.synergists;

        // Add data points to increase heat intensity based on sets and synergists scores
        if (synergists) {
          Object.entries(synergists).forEach(([synMuscle, score]) => {
            const mappedMuscles = MUSCLE_MAP[synMuscle.toLowerCase()];
            if (mappedMuscles) {
              for (const muscle of mappedMuscles)
                load.set(muscle, (load.get(muscle) ?? 0) + (setsCount * score) / 10);
            }
          });
        } else {
          const mappedMuscles = MUSCLE_MAP[primaryMuscle];
          if (mappedMuscles) {
            for (const muscle of mappedMuscles)
              load.set(muscle, (load.get(muscle) ?? 0) + setsCount);
          }
        }
      });
    });
    // Five steps against the muscle that worked the most: counting raw sets painted them all full.
    const top = Math.max(1, ...load.values());
    const data: IExerciseData[] = [];
    for (const [muscle, sets] of load)
      for (let step = Math.round((sets / top) * 5); step > 0; step--)
        data.push({ name: 'Workout', muscles: [muscle] });
    return data;
  }, [history, catalog]);

  // One hue, five strengths: the more sets a muscle took, the fuller the colour.
  const colors = [28, 46, 64, 82, 100].map(
    (share) => `color-mix(in srgb, var(--accent-primary) ${share}%, var(--bg-card))`,
  );
  const modelProps = {
    data: bodyData,
    highlightedColors: colors,
    bodyColor: 'color-mix(in srgb, var(--text-muted) 45%, var(--bg-card))',
    style: { width: '100%', height: '100%', display: 'flex', justifyContent: 'center' },
  };

  const [isReady, setIsReady] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setIsReady(true), 10);
    return () => clearTimeout(t);
  }, []);

  if (hideTitle) {
    return (
      <div className="flex gap-1 w-full justify-center items-center h-[140px]">
        {isReady && (
          <>
            <div className="flex-1 max-w-[66px] aspect-[1/2]">
              <Model type="anterior" {...modelProps} />
            </div>
            <div className="flex-1 max-w-[66px] aspect-[1/2]">
              <Model type="posterior" {...modelProps} />
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="card flex flex-col justify-between items-center h-full min-h-[190px] p-3 sm:p-4">
      <div className="wk-mini-head w-full flex items-center justify-between mb-1">
        <h3
          className="text-xs sm:text-sm font-bold tracking-tight whitespace-nowrap"
          style={{ color: 'var(--text-primary)' }}
        >
          Músculos
        </h3>
        <span
          className="shrink-0 whitespace-nowrap text-[10px] font-semibold px-1.5 py-0.5 rounded"
          style={{ color: 'var(--text-secondary)', background: 'var(--bg-glass-strong)' }}
        >
          7 días
        </span>
      </div>

      <div className="flex flex-row items-center justify-center gap-1.5 w-full my-auto">
        <div className="flex-1 min-w-0 max-w-[76px] sm:max-w-[88px] aspect-[1/2] flex items-center justify-center">
          {isReady && <Model type="anterior" {...modelProps} />}
        </div>
        <div className="flex-1 min-w-0 max-w-[76px] sm:max-w-[88px] aspect-[1/2] flex items-center justify-center">
          {isReady && <Model type="posterior" {...modelProps} />}
        </div>
      </div>

      <div
        className="flex items-center justify-center gap-2 text-[10px] font-medium"
        style={{ color: 'var(--text-secondary)' }}
      >
        <span>Frente</span>
        <span>•</span>
        <span>Espalda</span>
      </div>
      <div
        className="flex items-center justify-center gap-1 text-[11px] mt-1 whitespace-nowrap"
        style={{ color: 'var(--text-secondary)' }}
      >
        <span>Menos</span>
        {colors.map((color) => (
          <i
            key={color}
            aria-hidden
            style={{ width: 10, height: 10, borderRadius: 2, background: color }}
          />
        ))}
        <span>Más</span>
      </div>
    </div>
  );
}
