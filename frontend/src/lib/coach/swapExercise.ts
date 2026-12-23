import { doseUnit } from '../workout/hold';
import { kmOf } from './prescription';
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
    // Kilometres are the work of a cardio exercise, not its load.
    loadHint: kmOf(exercise.loadHint) ? exercise.loadHint : null,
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

/** The same content, whatever the order of its keys or how "nothing" is written: it may have been saved. */
const content = (value: unknown): string =>
  JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v)
            .filter(([, inner]) => inner != null)
            .sort(([a], [b]) => a.localeCompare(b)),
        )
      : v,
  );

/**
 * Swaps it in every session, or only that one. `undo` works on the program as it is by then: it puts
 * back those left as the swap left them, wherever they are in their day. The ones worked on since stay.
 */
export function swapIn(program: Program, from: ProgramExercise, to: Picked, everywhere: boolean) {
  const done: {
    week: number;
    dayIndex: number;
    at: number;
    was: ProgramExercise;
    now: string;
    twins: number;
  }[] = [];
  return {
    program: {
      ...program,
      days: program.days.map((day) => ({
        ...day,
        exercises: day.exercises.map((e, at) => {
          if (everywhere ? !same(e, from) : e !== from) return e;
          const next = swapped(e, to);
          done.push({
            week: day.week,
            dayIndex: day.dayIndex,
            at,
            was: e,
            now: content(next),
            // Already there and just the same: they are not the swap's to undo.
            twins: day.exercises.filter((other) => content(other) === content(next)).length,
          });
          return next;
        }),
      })),
    } satisfies Program,
    undo: (now: Program): { program: Program; left: number } => {
      let left = done.length;
      const days = now.days.map((day) => {
        const exercises = [...day.exercises];
        for (const { week, dayIndex, at, was, now: put, twins } of done) {
          if (week !== day.week || dayIndex !== day.dayIndex) continue;
          const still = (e?: ProgramExercise) => !!e && content(e) === put;
          if (exercises.filter(still).length <= twins) continue;
          const index = still(exercises[at]) ? at : exercises.findIndex(still);
          exercises[index] = was;
          left--;
        }
        return { ...day, exercises };
      });
      return { program: { ...now, days }, left };
    },
  };
}
