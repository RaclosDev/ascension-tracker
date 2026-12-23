import type { Program } from '@/lib/coach/coachPrograms';
import { createContext, useContext, useMemo } from 'react';
import { useProfessionalSettings } from '@/lib/coach/professionalSettings';
import { useCustomExercises } from '@/lib/workout/api';
import { getExerciseMap, useExerciseCatalog } from '@/lib/workout/exercises';
import { unitFor, type EffortMethod, type LoadUnit } from '@/lib/coach/prescription';
import type { AvoidedExercise } from '@/lib/coach/setup';
import type { ExerciseUse } from '@/lib/coach/exerciseHistory';
import { competitionLiftOf } from '@/lib/powerlifting';

/** The athlete's own effort method, when it differs from how the coach usually prescribes. */
export const AthleteEffort = createContext<EffortMethod | null>(null);

/** The training max of each competition lift for the athlete being planned, in kilos. */
const NOBODY: Partial<Record<string, number | null>> = {};
export const AthleteMaxes = createContext(NOBODY);

/** Exercises the coach has ruled out for the athlete being planned. */
export const AthleteAvoided = createContext<AvoidedExercise[]>([]);

/** What the athlete being planned has logged of each exercise, most trained first. */
export const AthleteHistory = createContext<ExerciseUse[]>([]);

/** The program being edited, for what an exercise's row changes beyond its own session. */
export const EditedProgram = createContext<{
  program: Program;
  /** The change goes over the program as it is by then. */
  change: (next: (program: Program) => Program) => void;
  undoToast: (message: string, onUndo: () => void) => void;
} | null>(null);

/** How this coach prescribes: effort method and the unit each exercise's load is written in. */
export function usePrescribing() {
  const athlete = useContext(AthleteEffort);
  const avoided = useContext(AthleteAvoided);
  const maxes = useContext(AthleteMaxes);
  const { data: settings } = useProfessionalSettings();
  const { data: catalog } = useExerciseCatalog();
  const { data: custom } = useCustomExercises();
  const exercises = useMemo(() => getExerciseMap(custom, catalog), [custom, catalog]);
  const dumbbell: LoadUnit = settings?.dumbbellLoad ?? 'EACH';
  return {
    // Weight loss trains without RPE/RIR unless one athlete has their own method set.
    effort:
      athlete ??
      (settings?.specialty === 'WEIGHT_LOSS'
        ? ('NONE' as EffortMethod)
        : (settings?.effortMethod ?? ('RIR' as EffortMethod))),
    unitOf: (exerciseId: string) => unitFor(exercises.get(exerciseId)?.equipment, dumbbell),
    /** Loaded one in each hand: its kilos are only clear with the unit written beside them. */
    pairedLoad: (exerciseId: string) =>
      unitFor(exercises.get(exerciseId)?.equipment, 'EACH') === 'EACH',
    muscleOf: (exerciseId: string) => exercises.get(exerciseId)?.muscle,
    maxOf: (lift: string) => maxes[lift] ?? null,
    /** False in the library: whose maxes they will be is known when it is given to someone. */
    planningSomeone: maxes !== NOBODY,
    /**
     * A competition lift for an athlete with its training max is prescribed in % by default: the
     * coach no longer switches it by hand, three clicks per lift and week.
     */
    percentLiftOf: (exerciseId: string) => {
      const lift = competitionLiftOf(exerciseId);
      return lift && maxes[lift] != null ? lift : undefined;
    },
    avoidedOf: (exerciseId: string) => avoided.find((item) => item.exerciseId === exerciseId),
  };
}
