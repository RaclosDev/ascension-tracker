import type { PrescribedLoad, Program, ProgramExercise, SetTarget } from './coachPrograms';

/** What a deload does to the week, said once so the button and its result agree. */
export const DELOAD_RULE = 'una serie menos, carga −10 % y esfuerzo máximo RPE 6 (RIR 4)';

const MAX_RPE = 6;
const MIN_RIR = 4;

const lighter = (load: PrescribedLoad | null | undefined): PrescribedLoad | null => {
  if (!load) return null;
  // A back-off follows the top set, which already comes down: its share stays as it is.
  if (load.mode === 'PERCENT_TOP') return load;
  if (load.mode === 'PERCENT_TM')
    return { ...load, amount: Math.round(load.amount * 0.9 * 2) / 2, resolvedKg: null };
  const step = load.increment ?? (load.unit === 'EACH' ? 1 : 2.5);
  return { ...load, amount: Math.max(step, Math.round((load.amount * 0.9) / step) * step) };
};

const easier = (set: SetTarget): SetTarget => ({
  ...set,
  rpe: set.rpe == null ? null : Math.min(set.rpe, MAX_RPE),
  rir: set.rir == null ? null : Math.max(set.rir, MIN_RIR),
  load: lighter(set.load),
});

/** One exercise of a deload week: a set fewer (never the top set nor the last one), lighter, easier. */
function deloadExercise(exercise: ProgramExercise): ProgramExercise {
  const sets = exercise.prescription?.sets;
  if (sets?.length) {
    // The last set goes, unless it is the only one or the day's top set.
    const kept = sets.length > 1 && sets.at(-1)!.kind !== 'TOP' ? sets.slice(0, -1) : sets;
    return {
      ...exercise,
      sets: kept.length,
      targetRpe: exercise.targetRpe == null ? null : Math.min(exercise.targetRpe, MAX_RPE),
      targetRir: exercise.targetRir == null ? null : Math.max(exercise.targetRir, MIN_RIR),
      prescription: {
        ...exercise.prescription,
        load: lighter(exercise.prescription?.load),
        sets: kept.map(easier),
      },
    };
  }
  return {
    ...exercise,
    sets: Math.max(1, exercise.sets - 1),
    targetRpe: exercise.targetRpe == null ? null : Math.min(exercise.targetRpe, MAX_RPE),
    targetRir: exercise.targetRir == null ? null : Math.max(exercise.targetRir, MIN_RIR),
    prescription: exercise.prescription
      ? { ...exercise.prescription, load: lighter(exercise.prescription.load) }
      : exercise.prescription,
  };
}

/** The week lightened as a deload, by {@link DELOAD_RULE}. */
export function deloadProgram(program: Program): Program {
  return {
    ...program,
    days: program.days.map((day) => ({ ...day, exercises: day.exercises.map(deloadExercise) })),
  };
}
