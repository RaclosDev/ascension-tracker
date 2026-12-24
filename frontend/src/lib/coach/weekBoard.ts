import { tidySupersets } from './superset';
import { addDays, format, parseISO } from 'date-fns';
import {
  addDay,
  findDay,
  MAX_EXERCISES_PER_DAY,
  moveItem,
  WEEKDAY_LABELS,
  type Program,
  type ProgramDay,
  type ProgramExercise,
  type SetTarget,
} from './coachPrograms';
import { protocolText, rowsOf, withRows } from './prescription';
import { restLabel } from './today';
import { formatAmount } from '@/utils/formatNumber';
import { MAX_KEYS, POWER_LABELS, POWER_LIFTS } from './powerlifting';
import { competitionLiftOf, LIFT_LABELS } from '@/lib/powerlifting';
import { MUSCLE_LABEL, type MuscleGroup } from '@/lib/workout/types';
import { doseUnit } from '../workout/hold';

/** What a day is called until the coach names it: its first competition lift, or «Día N». */
const autoName = (day: ProgramDay) => {
  const lift = day.exercises.map((e) => competitionLiftOf(e.exerciseId)).find(Boolean);
  return lift ? LIFT_LABELS[lift] : `Día ${day.dayIndex}`;
};

/** Days whose exercises changed take their new automatic name; one the coach wrote stays. */
export function renameDays(before: Program, next: Program): Program {
  const list = (day?: ProgramDay) => day?.exercises.map((e) => e.exerciseId).join() ?? '';
  return {
    ...next,
    days: next.days.map((day) => {
      const was = findDay(before, day.week, day.dayIndex);
      const automatic =
        // «Día 3» sent to Friday is no longer the third.
        /^Día [1-7]$/.test(day.name) ||
        (!!was && was.name === day.name && day.name === autoName(was));
      return automatic && list(was) !== list(day) ? { ...day, name: autoName(day) } : day;
    }),
  };
}

const byDay = (days: ProgramDay[]) => [...days].sort((a, b) => a.dayIndex - b.dayIndex);

/**
 * Copies or moves a whole session to another weekday. When the target already has a session it is
 * replaced or the exercises are appended. Returns null when the result would not fit in one day.
 */
export function sendDay(
  program: Program,
  from: number,
  to: number,
  move: boolean,
  clash: 'replace' | 'merge',
): Program | null {
  const source = findDay(program, 1, from);
  if (!source || from === to) return program;
  const target = findDay(program, 1, to);
  const sent: ProgramDay =
    target && clash === 'merge'
      ? { ...target, exercises: [...target.exercises, ...structuredClone(source.exercises)] }
      : { ...structuredClone(source), dayIndex: to };
  if (sent.exercises.length > MAX_EXERCISES_PER_DAY) return null;
  return {
    ...program,
    days: byDay([
      ...program.days.filter((day) => day.dayIndex !== to && !(move && day.dayIndex === from)),
      sent,
    ]),
  };
}

/**
 * Copies or moves one exercise to another weekday (or to another position of its own day).
 * A rest day becomes a session. Returns null when the target day is already full.
 */
export function sendExercise(
  program: Program,
  from: number,
  index: number,
  to: number,
  move: boolean,
  at?: number,
): Program | null {
  const exercise = findDay(program, 1, from)?.exercises[index];
  if (!exercise) return program;
  if (from === to) {
    if (!move && findDay(program, 1, from)!.exercises.length >= MAX_EXERCISES_PER_DAY) return null;
    return {
      ...program,
      days: program.days.map((day) =>
        day.dayIndex !== from
          ? day
          : {
              ...day,
              exercises: move
                ? moveItem(day.exercises, index, at ?? index)
                : [
                    ...day.exercises.slice(0, index + 1),
                    structuredClone(exercise),
                    ...day.exercises.slice(index + 1),
                  ],
            },
      ),
    };
  }
  const base = addDay(program, 1, to);
  const target = findDay(base, 1, to)!;
  if (target.exercises.length >= MAX_EXERCISES_PER_DAY) return null;
  const position = Math.min(at ?? target.exercises.length, target.exercises.length);
  return {
    ...base,
    days: base.days.map((day) => {
      if (day.dayIndex === to)
        return {
          ...day,
          exercises: [
            ...day.exercises.slice(0, position),
            // Its pair stays behind: on the new day it goes on its own.
            { ...structuredClone(exercise), supersetGroup: null },
            ...day.exercises.slice(position),
          ],
        };
      if (move && day.dayIndex === from)
        return { ...day, exercises: tidySupersets(day.exercises.filter((_, i) => i !== index)) };
      return day;
    }),
  };
}

type Group = MuscleGroup | 'other';
interface Load {
  sets: number;
  /** Sets whose kilos are known: without them the tonnage says nothing. */
  weighed: number;
  tonnage: number;
}

/** The athlete's training max of a lift, to read percentages in kilos before they are published. */
export type MaxOf = (lift: string) => number | null;

/** Kilos of one set: as written, as published, or worked out from the training max. */
function setKilos(load: SetTarget['load'], maxOf?: MaxOf): number | null {
  if (!load) return null;
  if (load.mode === 'KG') return load.amount;
  if (load.mode === 'PERCENT_TOP') return null;
  if (load.resolvedKg != null) return load.resolvedKg;
  const max = load.lift ? maxOf?.(load.lift) : null;
  if (max == null) return null;
  const step = load.increment ?? 2.5;
  return Math.round((max * load.amount) / 100 / step) * step;
}

/** Work sets (warm-ups excluded) and estimated tonnage of one exercise. */
function exerciseLoad(exercise: ProgramExercise, maxOf?: MaxOf): Load {
  let sets = 0;
  let weighed = 0;
  let tonnage = 0;
  const rows = rowsOf(exercise);
  // A back-off taken from the top set weighs that share of the top set's kilos.
  const top = rows.find((row) => row.kind === 'TOP');
  const topKg = top ? setKilos(top.load, maxOf) : null;
  for (const row of rows) {
    if (row.kind === 'WARMUP') continue;
    sets += 1;
    const share = row.load?.mode === 'PERCENT_TOP' ? row.load : null;
    const kg = share
      ? topKg == null
        ? null
        : Math.round((topKg * share.amount) / 100 / (share.increment ?? 2.5)) *
          (share.increment ?? 2.5)
      : setKilos(row.load, maxOf);
    // A plank with a plate is time under it, not a tonnage.
    if (kg != null && row.reps != null && !doseUnit(exercise)) {
      weighed += 1;
      // Dumbbells count what is written, each one's kilos: the way the athlete's sessions add up.
      tonnage += kg * row.reps;
    }
  }
  return { sets, weighed, tonnage };
}

function loadByGroup(
  program: Program,
  muscleOf: (exerciseId: string) => MuscleGroup | undefined,
  maxOf?: MaxOf,
) {
  const groups = new Map<Group, Load>();
  for (const exercise of program.days.flatMap((day) => day.exercises)) {
    const group = muscleOf(exercise.exerciseId) ?? 'other';
    const load = exerciseLoad(exercise, maxOf);
    const total = groups.get(group) ?? { sets: 0, weighed: 0, tonnage: 0 };
    groups.set(group, {
      sets: total.sets + load.sets,
      weighed: total.weighed + load.weighed,
      tonnage: total.tonnage + load.tonnage,
    });
  }
  return groups;
}

/** How much more than last week counts as a jump worth a warning. */
const JUMP = 0.3;

export interface WeekVolume {
  groups: { id: Group; label: string; sets: number; before: number | null; jump: boolean }[];
  sets: number;
  tonnage: number;
  tonnageBefore: number | null;
}

/** Weekly work sets per muscle group, compared with the week before when there is one. */
export function weekVolume(
  program: Program,
  last: Program | null,
  muscleOf: (exerciseId: string) => MuscleGroup | undefined,
  maxOf?: MaxOf,
): WeekVolume {
  const now = loadByGroup(program, muscleOf, maxOf);
  const before = last ? loadByGroup(last, muscleOf, maxOf) : null;
  const sum = (groups: Map<Group, Load>, key: keyof Load) =>
    [...groups.values()].reduce((total, load) => total + load[key], 0);
  const comparable = (groups: Map<Group, Load>) =>
    sum(groups, 'weighed') >= sum(groups, 'sets') * 0.8;
  return {
    groups: [...now.entries()]
      .filter(([, load]) => load.sets > 0)
      .map(([id, load]) => {
        const previous = before ? (before.get(id)?.sets ?? 0) : null;
        return {
          id,
          label: id === 'other' ? 'Otros' : MUSCLE_LABEL[id],
          sets: load.sets,
          before: previous,
          jump: previous != null && previous > 0 && load.sets > previous * (1 + JUMP),
        };
      })
      .sort((a, b) => b.sets - a.sets || a.label.localeCompare(b.label, 'es')),
    sets: sum(now, 'sets'),
    // With most sets still without kilos it would read as the whole week's.
    tonnage: comparable(now) ? Math.round(sum(now, 'tonnage')) : 0,
    // Weeks with sets still without kilos are not compared: «+7260 %» is a gap, not a jump.
    tonnageBefore:
      before && comparable(now) && comparable(before) ? Math.round(sum(before, 'tonnage')) : null,
  };
}

/** The week as plain text, to paste into a message or a document. */
export function weekText(program: Program, weekStart: string): string {
  const start = parseISO(weekStart);
  const lines = [`${program.name} · semana del ${format(start, 'dd/MM/yyyy')}`];
  if (program.notes) lines.push(program.notes);
  for (const day of byDay(program.days)) {
    const date = format(addDays(start, day.dayIndex - 1), 'dd/MM');
    lines.push('', `${WEEKDAY_LABELS[day.dayIndex - 1]} ${date} · ${day.name || 'Sesión'}`);
    if (day.notes) lines.push(day.notes);
    day.exercises.forEach((exercise, i) => {
      const rest =
        exercise.restSeconds != null ? ` · descanso ${restLabel(exercise.restSeconds)}` : '';
      lines.push(
        `${i + 1}. ${exercise.exerciseName ?? exercise.exerciseId}: ${protocolText(exercise)}${rest}`,
      );
      if (exercise.notes) lines.push(`   ${exercise.notes}`);
    });
  }
  return lines.join('\n');
}

/** All that is asked of each exercise; its superset, by what goes with it and not by its number. */
const prescribed = (exercise: ProgramExercise, _: number, all: ProgramExercise[]) =>
  JSON.stringify([
    exercise.exerciseId,
    exercise.variantGrip ?? '',
    exercise.variantMachine ?? '',
    // The kilos a percentage works out to are the server's, not something the coach changed.
    rowsOf(exercise).map(({ kind, reps, repsMax, rpe, rir, notes, load }) => [
      kind,
      reps,
      repsMax ?? null,
      rpe,
      rir,
      notes ?? '',
      load && [load.mode, load.amount, load.unit, load.lift ?? null, load.increment ?? 2.5],
    ]),
    exercise.restSeconds,
    exercise.loadHint ?? '',
    exercise.notes ?? '',
    exercise.supersetGroup == null
      ? []
      : all.filter((e) => e.supersetGroup === exercise.supersetGroup).map((e) => e.exerciseId),
  ]);

const sameDay = (a?: ProgramDay, b?: ProgramDay) =>
  !a || !b
    ? a === b
    : (a.notes ?? '') === (b.notes ?? '') &&
      a.exercises.map(prescribed).join() === b.exercises.map(prescribed).join();

/**
 * Takes back a change that went from `before` to `after` in some days, leaving the rest as it is now.
 * Null when one of those days was written in since: undoing would take that with it.
 */
export function restoreDays(
  now: Program,
  before: Program,
  after: Program,
  days: number[],
): Program | null {
  if (days.some((day) => !sameDay(findDay(now, 1, day), findDay(after, 1, day)))) return null;
  return {
    ...now,
    days: byDay([
      ...now.days.filter((day) => !days.includes(day.dayIndex)),
      ...before.days.filter((day) => days.includes(day.dayIndex)),
    ]),
  };
}

/** The dose in short, without the kilos a percentage works out to: only one of the two may have them. */
const asked = (exercise: ProgramExercise) =>
  protocolText(
    withRows(
      exercise,
      rowsOf(exercise).map((row) => ({
        ...row,
        load: row.load && { ...row.load, resolvedKg: null },
      })),
    ),
    true,
  );

/** What separates two versions of the same exercise: what is asked for, or else what goes with it. */
function exerciseDiff(was: ProgramExercise, now: ProgramExercise): string {
  const [before, after] = [asked(was), asked(now)];
  if (before !== after) {
    const [had, has] = [before.split(' · '), after.split(' · ')];
    // Part by part, only what changes: the rest is on screen already.
    const only = (parts: string[]) =>
      had.length === has.length ? parts.filter((_, i) => had[i] !== has[i]) : parts;
    const note = (was.notes ?? '') !== (now.notes ?? '') ? ' y otra nota' : '';
    return `${only(had).join(' · ')} → ${only(has).join(' · ')}${note}`;
  }
  const rest = (e: ProgramExercise) => (e.restSeconds == null ? 'libre' : restLabel(e.restSeconds));
  if (was.restSeconds !== now.restSeconds) return `descanso ${rest(was)} → ${rest(now)}`;
  if (
    (was.variantGrip ?? '') !== (now.variantGrip ?? '') ||
    (was.variantMachine ?? '') !== (now.variantMachine ?? '')
  )
    return 'otra variante';
  if ((was.supersetGroup == null) !== (now.supersetGroup == null))
    return now.supersetGroup == null ? 'sin superserie' : 'en superserie';
  if ((was.notes ?? '') !== (now.notes ?? '')) return 'otra nota';
  return 'otra pauta';
}

/** What differs between two versions of a week, a line each: «Curl: 3 × 10 → 3 × 12». */
export function weekDiff(before: ProgramDay[], after: ProgramDay[]): string[] {
  const lines = new Set<string>();
  const name = (exercise: ProgramExercise) => exercise.exerciseName ?? exercise.exerciseId;
  const label = (day: ProgramDay) => WEEKDAY_LABELS[day.dayIndex - 1];
  for (const day of byDay(after)) {
    const was = before.find((d) => d.dayIndex === day.dayIndex);
    if (!was) {
      lines.add(`${label(day)}: sesión nueva`);
      continue;
    }
    const had = was.exercises.map(prescribed);
    const has = day.exercises.map(prescribed);
    // The same exercise twice in a day is set against itself, the untouched one apart.
    const left = was.exercises.filter((_, i) => !has.includes(had[i]));
    day.exercises.forEach((exercise, i) => {
      if (had.includes(has[i])) return;
      const at = left.findIndex((e) => e.exerciseId === exercise.exerciseId);
      if (at < 0) lines.add(`${name(exercise)}: nuevo`);
      else lines.add(`${name(exercise)}: ${exerciseDiff(left.splice(at, 1)[0], exercise)}`);
    });
    for (const exercise of left) lines.add(`${name(exercise)}: quitado`);
    if (had.join() !== has.join() && [...had].sort().join() === [...has].sort().join())
      lines.add(`${label(day)}: otro orden`);
    // The name follows the exercises by itself: it counts only when nothing else changed.
    if (had.join() === has.join() && was.name !== day.name)
      lines.add(`${label(day)}: ahora «${day.name}»`);
    if ((was.notes ?? '') !== (day.notes ?? '')) lines.add(`${label(day)}: otra nota`);
  }
  for (const day of byDay(before))
    if (!after.some((d) => d.dayIndex === day.dayIndex)) lines.add(`${label(day)}: sin sesión`);
  return [...lines];
}

/**
 * The kilos that publishing moves because the training max is another: «Sentadilla: 97,5 → 105 kg (TM 150)».
 * Each pair is a week as the athlete has it and as it would be; a set asked for another way is not of these.
 */
export function kilosDiff(
  weeks: { before: ProgramDay[]; after: ProgramDay[] }[],
  maxOf: MaxOf,
): string[] {
  const moved = new Map<string, [had: number, has: number][]>();
  const loads = ({ prescription }: ProgramExercise) => [
    prescription?.load,
    ...(prescription?.sets ?? []).map((set) => set.load),
  ];
  for (const { before, after } of weeks)
    for (const day of after) {
      const left = [...(before.find((d) => d.dayIndex === day.dayIndex)?.exercises ?? [])];
      for (const exercise of day.exercises) {
        const at = left.findIndex((e) => e.exerciseId === exercise.exerciseId);
        if (at < 0) continue;
        const given = loads(left.splice(at, 1)[0]);
        loads(exercise).forEach((load, i) => {
          const was = given[i];
          if (!load?.lift || load.mode !== 'PERCENT_TM' || was?.mode !== 'PERCENT_TM') return;
          if (was.lift !== load.lift || was.amount !== load.amount) return;
          const kg = setKilos({ ...load, resolvedKg: null }, maxOf);
          if (kg == null || was.resolvedKg == null || was.resolvedKg === kg) return;
          moved.set(load.lift, [...(moved.get(load.lift) ?? []), [was.resolvedKg, kg]]);
        });
      }
    }
  const range = (kilos: number[]) =>
    [...new Set([Math.min(...kilos), Math.max(...kilos)])].map((kg) => formatAmount(kg)).join('–');
  return POWER_LIFTS.flatMap((lift) => {
    const sets = moved.get(MAX_KEYS[lift]);
    if (!sets) return [];
    const [had, has] = [sets.map(([kg]) => kg), sets.map(([, kg]) => kg)];
    return `${POWER_LABELS[lift]}: ${range(had)} → ${range(has)} kg (TM ${formatAmount(maxOf(MAX_KEYS[lift])!)})`;
  });
}

/** The first of a list, a line each, and how many more there are. */
export const firstLines = (lines: string[], most = 4) =>
  (lines.length > most + 1
    ? [...lines.slice(0, most), `y ${lines.length - most} cambios más`]
    : lines
  ).join('\n');
