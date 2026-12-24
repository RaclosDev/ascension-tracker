import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import type { RecentExercise, RecentWorkout, WorkoutSet } from './types';
import { doseUnit, type DoseUnit } from './hold';
import { formatAmount, formatNumber } from '@/utils/formatNumber';

// es-ES only groups from five digits by default; "always" keeps 6.295 kg consistent with 13.300 kg.
const kgFmt = new Intl.NumberFormat('es-ES', {
  maximumFractionDigits: 1,
  useGrouping: 'always',
} as unknown as Intl.NumberFormatOptions);

export function formatKg(n: number) {
  return `${kgFmt.format(n)} kg`;
}

/** Kilos moved in total: tens of grams say nothing next to thousands. */
export const formatVolume = (n: number) => formatKg(Math.round(n));

export function formatDuration(ms: number) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Session length for summaries: "58 min", "1 h 09 min". */
export function formatSessionLength(ms: number) {
  const totalMin = Math.max(0, Math.round(ms / 60000));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min`;
}

export function formatRest(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** «45 s» or «1:30»: the rest as everywhere else it is written. */
export function formatRestFriendly(sec: number): string {
  return sec < 60 ? `${Math.max(0, sec)} s` : formatRest(sec);
}

/** The year is only said when it is not this one. */
const otherYear = (ts: number) =>
  new Date(ts).getFullYear() === new Date().getFullYear() ? '' : ' yyyy';

export function formatDay(ts: number) {
  return format(ts, `EEE d MMM${otherYear(ts)}`, { locale: es });
}

export function formatDayLong(ts: number) {
  return format(ts, `EEEE d 'de' MMMM${otherYear(ts) && " 'de' yyyy"}`, { locale: es });
}

export function sessionVolume(exercises: RecentExercise[]) {
  let total = 0;
  for (const ex of exercises) {
    for (const set of ex.sets) {
      if (!set.completed) continue;
      const w = Number.parseFloat(set.weight);
      const r = Number.parseFloat(set.reps);
      if (Number.isFinite(w) && Number.isFinite(r)) total += w * r;
    }
  }
  return total;
}

/** What a session moved, in what it is counted: kilos, repetitions, kilometres or seconds held. */
export function sessionLoad(
  exercises: RecentExercise[],
  catalog: ReadonlyMap<string, { name: string }>,
): { label: string; value: number; unit: string } {
  const volume = sessionVolume(exercises);
  if (volume > 0) return { label: 'Volumen', value: Math.round(volume), unit: 'kg' };
  let reps = 0;
  let held = 0;
  let distance = 0;
  for (const ex of exercises) {
    const hold =
      doseUnit({
        exerciseId: ex.exerciseId,
        exerciseName: catalog.get(ex.exerciseId)?.name,
      }) === 's';
    for (const set of ex.sets) {
      if (!set.completed) continue;
      if (hold) held += Number(set.reps) || 0;
      else reps += Number(set.reps) || 0;
      distance += Number(set.distance) || 0;
    }
  }
  if (reps > 0) return { label: 'Repeticiones', value: reps, unit: 'reps' };
  if (distance > 0) return { label: 'Distancia', value: distance, unit: 'km' };
  return { label: 'Aguante', value: held, unit: 's' };
}

export const loadText = (load: { value: number; unit: string }) =>
  load.value > 0 ? `${formatNumber(load.value, 2)} ${load.unit}` : '—';

export const MAX_SESSION_MIN = 999;

/** Minutes of a session, one at least: some old ones start and end at once. */
export const sessionMinutes = (startedAt: number, finishedAt: number) => {
  const ms = finishedAt - startedAt;
  return ms < 0 ? -1 : Math.max(1, Math.round(ms / 60_000));
};

/** A moment as a date and time field holds it. */
export const toDatetimeField = (timestamp: number) => format(timestamp, "yyyy-MM-dd'T'HH:mm");

/** What a date and time field says; NaN while it is empty or half written. */
export const fromDatetimeField = (text: string) => new Date(text || NaN).getTime();

/** What is wrong with when a session was, to say it under its fields. */
export function sessionTimeProblem(startedAt: number, minutes: number): string | null {
  // A year half written («0202») is a date too, long before any session.
  if (!(startedAt >= 0)) return 'Pon la fecha y la hora del entreno';
  if (!(minutes >= 1 && minutes <= MAX_SESSION_MIN))
    return `La duración, entre 1 y ${MAX_SESSION_MIN} minutos`;
  // Two devices may be some minutes apart.
  if (startedAt > Date.now() + 5 * 60_000) return 'El entreno no puede empezar en el futuro';
  return null;
}

/** «1 serie», «14 series». */
export const setsText = (sets: number) => `${sets} ${sets === 1 ? 'serie' : 'series'}`;

export function completedSets(exercises: RecentExercise[]) {
  return exercises.reduce((n, ex) => n + ex.sets.filter(setDone).length, 0);
}

export function matchVariant(
  v1?: { grip?: string | null; machine?: string | null },
  v2?: { grip?: string | null; machine?: string | null },
): boolean {
  const g1 = (v1?.grip || '').trim().toLowerCase();
  const g2 = (v2?.grip || '').trim().toLowerCase();
  const m1 = (v1?.machine || '').trim().toLowerCase();
  const m2 = (v2?.machine || '').trim().toLowerCase();
  return g1 === g2 && m1 === m2;
}

/**
 * A lift written down with 0 repetitions was not made: it is no record nor best weight. Neither are kilos
 * without any repetitions or time: the app does not tick those, they are missed ones from old imports.
 */
export const missedLift = (set: {
  reps?: string | number | null;
  weight?: string | number | null;
  distance?: string | number | null;
  duration?: string | null;
}) => {
  const reps = Number.parseFloat(String(set.reps ?? ''));
  return (
    reps === 0 ||
    (Number.isNaN(reps) && Number(set.weight) > 0 && !Number(set.distance) && !set.duration)
  );
};

/** What counts as a set done, everywhere: ticked, and not a missed lift. */
export const setDone = (set: { completed: boolean } & Parameters<typeof missedLift>[0]) =>
  set.completed && !missedLift(set);

export function isPrSet(
  exerciseId: string,
  variant: { grip?: string | null; machine?: string | null } | undefined,
  weight: string,
  history: RecentWorkout[],
  excludeWorkoutId?: string,
) {
  const w = Number.parseFloat(weight);
  if (!Number.isFinite(w) || w <= 0) return false;
  let best = 0;
  for (const session of history) {
    if (excludeWorkoutId && session.id === excludeWorkoutId) continue;
    for (const ex of session.exercises) {
      if (ex.exerciseId !== exerciseId) continue;
      if (!matchVariant(ex.variant, variant)) continue;
      for (const set of ex.sets) {
        if (!set.completed || missedLift(set)) continue;
        const sw = Number.parseFloat(set.weight);
        if (Number.isFinite(sw) && sw > best) best = sw;
      }
    }
  }
  return w > best && best > 0;
}

/**
 * A figure left half typed («2.», «.», «-5») would make the server refuse the whole workout: it is
 * turned into a valid one, or into nothing. A past workout brings its figures as numbers.
 */
export function cleanDecimal(text: string | number, { per = 100, max = 99_999_999 } = {}): string {
  const n = Number.parseFloat(String(text).trim().replace(',', '.'));
  if (!Number.isFinite(n) || n < 0) return '';
  return String(Math.round(Math.min(n, max) * per) / per);
}

/** Minutes as a clock reads them: 30 is «30:00», 24.5 is «24:30» and 90 is «1:30:00». */
export function clockOf(minutes: number): string {
  const total = Math.round(minutes * 60);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(total % 60)}` : `${m}:${pad(total % 60)}`;
}

/** The time of a cardio set, always read the same: old ones were saved as bare minutes. */
export const clockText = (duration?: string | null) => {
  const text = String(duration ?? '').trim();
  return /^\d+([.,]\d+)?$/.test(text) ? clockOf(Number(text.replace(',', '.'))) : text;
};

/** A set as it is done: «100 × 5», «12 reps», «60 s» or «5 km · 25:00». */
export function setText(
  set: Pick<WorkoutSet, 'weight' | 'reps' | 'distance' | 'duration'>,
  unit: DoseUnit,
) {
  if (set.distance || set.duration)
    return [
      Number(set.distance) > 0 && `${formatAmount(set.distance ?? 0)} km`,
      clockText(set.duration),
    ]
      .filter(Boolean)
      .join(' · ');
  if (Number(set.weight) > 0)
    return `${formatAmount(set.weight)} × ${set.reps || '—'}${unit === 's' ? ' s' : ''}`;
  return set.reps ? `${set.reps} ${unit === 's' ? 's' : 'reps'}` : '—';
}

type FiguredSet = Pick<WorkoutSet, 'reps'> &
  Partial<Pick<WorkoutSet, 'type' | 'weight' | 'distance' | 'duration'>> & { completed: boolean };

const figure = (value?: string | number | null) =>
  Number.parseFloat(String(value ?? '').replace(',', '.')) || 0;

/**
 * The best set wherever one is named: the heaviest and, at the same kilos, the one with more repetitions
 * or seconds; a run, the longest and then the fastest. A warm-up or a missed lift only when there is
 * nothing else.
 */
export function bestSet<T extends FiguredSet>(sets: T[]): T | null {
  const done = sets.filter((s) => s.completed);
  const made = done.filter((s) => !missedLift(s));
  const working = made.filter((s) => s.type !== 'warmup');
  const minutes = (s: T) => clockMinutes(s.duration) || 0;
  const over = (a: T, b: T) =>
    figure(a.weight) - figure(b.weight) ||
    figure(a.reps) - figure(b.reps) ||
    figure(a.distance) - figure(b.distance) ||
    // Without a distance, or without a time to compare, the longer one.
    (minutes(a) - minutes(b)) * (figure(a.distance) > 0 && minutes(a) && minutes(b) ? -1 : 1);
  return (
    [working, made, done]
      .find((some) => some.length > 0)
      ?.reduce((best, s) => (over(s, best) > 0 ? s : best)) ?? null
  );
}

/** That set in words: «100 kg × 5», «75 s» or «5 km · 25:00»; nothing when it was missed or left empty. */
export function bestSetText(sets: FiguredSet[], unit: DoseUnit): string | null {
  const best = bestSet(sets);
  if (!best || missedLift(best)) return null;
  const { weight = '', reps, distance, duration } = best;
  if (figure(weight) > 0 && !distance && !duration)
    return `${formatAmount(weight)} kg × ${reps || '—'}${unit === 's' ? ' s' : ''}`;
  const text = setText({ weight, reps, distance, duration }, unit);
  return text === '—' ? null : text;
}

/** «25:30» in minutes; NaN when it says nothing. */
export function clockMinutes(duration?: string | null): number {
  const parts = clockText(duration).split(':').map(Number);
  return parts.length < 2 ? NaN : parts.reduce((total, part) => total * 60 + part, 0) / 60;
}

/** The numeric keyboard has no colon: «2530» is 25:30, and «25» are minutes. */
export function cleanDuration(text: string): string {
  const digits = text.trim();
  if (/^\d{1,3}[.,]\d+$/.test(digits)) return clockText(digits);
  if (!/^\d{1,6}$/.test(digits)) return digits;
  if (digits.length <= 2) return `${Number(digits)}:00`;
  return digits.replace(/(\d{2})$/, ':$1').replace(/^(\d+)(\d{2}):/, '$1:$2:');
}

/** RIR goes in half points, as the server takes it; RPE only needs to be a figure up to 10. */
export const cleanEffort = (kind: 'RPE' | 'RIR', text: string) =>
  cleanDecimal(text, { per: kind === 'RIR' ? 2 : 100, max: 10 });

export function cleanSet(set: WorkoutSet): WorkoutSet {
  const copy = { ...set };
  if (copy.weight) copy.weight = cleanDecimal(copy.weight);
  if (copy.distance) copy.distance = cleanDecimal(copy.distance);
  if (copy.rpe) copy.rpe = cleanEffort('RPE', copy.rpe);
  if (copy.rir) copy.rir = cleanEffort('RIR', copy.rir);
  return copy;
}

/**
 * What a set is compared with and filled from. `setIndex` counts among the sets of its own kind: warm-ups
 * with warm-ups, working sets with working sets. The last day with any of them done answers for all: one
 * left undone, missed or beyond them takes the nearest done before it that day, or else after it. A warm-up
 * stands for a working set only when none was ever done.
 */
function previousSet(
  exerciseId: string,
  variant: { grip?: string | null; machine?: string | null } | undefined,
  setIndex: number,
  history: RecentWorkout[],
  warmup: boolean,
) {
  const sessions = history.flatMap(
    (session) =>
      session.exercises.find(
        (e) => e.exerciseId === exerciseId && matchVariant(e.variant, variant),
      ) ?? [],
  );
  for (const kind of warmup ? [true] : [false, true]) {
    for (const ex of sessions) {
      const sets = ex.sets.filter((s) => (s.type === 'warmup') === kind);
      const set =
        sets
          .slice(0, setIndex + 1)
          .filter(setDone)
          .at(-1) ?? sets.find(setDone);
      if (set) return set;
    }
  }
  return undefined;
}

export function previousSetLabel(
  exerciseId: string,
  variant: { grip?: string | null; machine?: string | null } | undefined,
  setIndex: number,
  history: RecentWorkout[],
  warmup = false,
) {
  const set = previousSet(exerciseId, variant, setIndex, history, warmup);
  if (!set || !(Number(set.reps) > 0)) return '';
  // Bodyweight has no kilos to say.
  return `${Number(set.weight) > 0 ? `${set.weight} ` : ''}× ${set.reps}`;
}

/** The run of last time: «5 km», or its time when it had no distance. */
export function previousRun(
  exerciseId: string,
  variant: { grip?: string | null; machine?: string | null } | undefined,
  setIndex: number,
  history: RecentWorkout[],
  warmup = false,
) {
  const set = previousSet(exerciseId, variant, setIndex, history, warmup);
  if (Number(set?.distance) > 0) return `${formatAmount(Number(set?.distance))} km`;
  return clockText(set?.duration);
}

export function previousFill(
  exerciseId: string,
  variant: { grip?: string | null; machine?: string | null } | undefined,
  setIndex: number,
  history: RecentWorkout[],
  warmup = false,
) {
  const set = previousSet(exerciseId, variant, setIndex, history, warmup);
  if (!set) return { weight: '', reps: '' };
  const { weight, reps, distance, duration } = set;
  return {
    weight,
    reps,
    ...(distance ? { distance } : {}),
    ...(duration ? { duration } : {}),
  };
}

export function formatVariant(variant?: { grip?: string; machine?: string }): string {
  if (!variant) return '';
  const parts: string[] = [];
  if (variant.machine) parts.push(variant.machine);
  if (variant.grip) parts.push(variant.grip);
  if (parts.length === 0) return '';
  return `(${parts.join(' - ')})`;
}

export function normalizeString(str: string) {
  if (!str) return '';
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}
