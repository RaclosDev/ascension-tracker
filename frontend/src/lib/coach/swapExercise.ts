import { doseUnit } from '../workout/hold';
import {
  newExercise,
  type PrescribedLoad,
  type Program,
  type ProgramExercise,
} from './coachPrograms';

type Picked = { id: string; name: string };

/** A share of that day's top set holds for any exercise; kilos and training-max shares were for the old one. */
const keptLoad = (load: PrescribedLoad | null | undefined) =>
  load?.mode === 'PERCENT_TOP' ? load : null;

/** The same work with another exercise: sets, reps, effort, rest, notes and superset stay. */
export function swapped(exercise: ProgramExercise, to: Picked): ProgramExercise {
  const next = { ...exercise, exerciseId: to.id, exerciseName: to.name };
  const fresh = newExercise(to.id, to.name);
  // Reps do not turn into minutes or seconds: the new one starts from its own dose.
  if (doseUnit(exercise) !== doseUnit(next))
    return { ...fresh, notes: exercise.notes, supersetGroup: exercise.supersetGroup };
  const { prescription } = exercise;
  return {
    ...next,
    variantGrip: null,
    variantMachine: null,
    loadHint: null,
    prescription: prescription && {
      ...prescription,
      load: keptLoad(prescription.load),
      sets: prescription.sets?.map((set) => ({ ...set, load: keptLoad(set.load) })),
    },
  };
}

const same = (a: ProgramExercise, b: ProgramExercise) =>
  a.exerciseId === b.exerciseId &&
  (a.variantGrip ?? null) === (b.variantGrip ?? null) &&
  (a.variantMachine ?? null) === (b.variantMachine ?? null);

/** In how many sessions the exercise is, with that grip and machine. */
export const sessionsWith = (program: Program, exercise: ProgramExercise) =>
  program.days.filter((day) => day.exercises.some((e) => same(e, exercise))).length;

/**
 * Swaps it in every session. `undo` works on the program as it is by then, which may have been saved and
 * read again: it puts back those still in their place and leaves the rest alone.
 */
export function swapEverywhere(program: Program, from: ProgramExercise, to: Picked) {
  const before = new Map<string, ProgramExercise>();
  const each = (
    p: Program,
    change: (e: ProgramExercise, place: string) => ProgramExercise,
  ): Program => ({
    ...p,
    days: p.days.map((day) => ({
      ...day,
      exercises: day.exercises.map((e, i) => change(e, `${day.week}:${day.dayIndex}:${i}`)),
    })),
  });
  return {
    program: each(program, (e, place) => {
      if (!same(e, from)) return e;
      before.set(place, e);
      return swapped(e, to);
    }),
    undo: (now: Program) =>
      each(now, (e, place) => (e.exerciseId === to.id && before.get(place)) || e),
  };
}
