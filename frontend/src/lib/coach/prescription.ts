import type { PrescribedLoad, Program, ProgramExercise, SetTarget } from './coachPrograms';
import { DOSE_MAX, doseUnit, type DoseUnit } from '../workout/hold';
import { formatNumber } from '../../utils/formatNumber';

const n = (value: number) => formatNumber(value, 2);
const KINDS = { WORK: 'Trabajo', WARMUP: 'Calentamiento', TOP: 'Top set', BACKOFF: 'Back-off' };
export function loadText(load?: PrescribedLoad | null): string {
  if (!load) return '';
  const unit = load.unit === 'EACH' ? ' por mancuerna / lado' : ' totales';
  if (load.mode === 'KG') return `${n(load.amount)} kg${unit}`;
  if (load.mode === 'PERCENT_TOP') return topShareText(load.amount);
  const lift = { squat: 'sentadilla', bench: 'banca', deadlift: 'peso muerto' }[
    load.lift ?? 'squat'
  ];
  return `${n(load.amount)} % TM ${lift}${load.resolvedKg != null ? ` = ${n(load.resolvedKg)} kg${unit} (TM ${load.referenceKg == null ? '—' : n(load.referenceKg)} kg, ${new Date(`${load.referenceDate}T00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })})` : ` · redondeo ${n(load.increment ?? 2.5)} kg`}`;
}
/** «Top set −10 %»: a back-off read as how much lighter it is than the top set. */
export const topShareText = (percent: number) => `top set −${n(100 - percent)} %`;
function resolvedWeight(load?: PrescribedLoad | null): number | null {
  return load?.mode === 'KG' ? load.amount : (load?.resolvedKg ?? null);
}

/** «3 × 45» says «3 × 45 s» when what is counted is time. */
const withUnit = (text: string, exercise: ProgramExercise) => {
  const unit = doseUnit(exercise);
  return unit ? text.replace(/× [\d–/]+/g, (dose) => `${dose}\u00a0${unit}`) : text;
};

export function prescribedSet(exercise: ProgramExercise, index: number) {
  const set = exercise.prescription?.sets?.[index];
  const load = set?.load ?? exercise.prescription?.load;
  const min = set ? set.reps : (exercise.repsMin ?? exercise.repsMax);
  const max = set ? (set.repsMax ?? set.reps) : (exercise.repsMax ?? exercise.repsMin);
  const rpe = set ? set.rpe : exercise.targetRpe;
  const rir = set ? set.rir : exercise.targetRir;
  const effort =
    rpe != null ? { kind: 'RPE', value: rpe } : rir != null ? { kind: 'RIR', value: rir } : null;
  const weight = resolvedWeight(load);
  const unit = doseUnit(exercise);
  const loadLabel =
    load?.mode === 'KG' && load.unit === 'TOTAL'
      ? `${n(load.amount)} kg`
      : loadText(load) || exercise.loadHint || (unit ? '' : 'Carga libre');
  const repsLabel = min != null ? (min === max ? String(min) : `${min}–${max}`) : null;
  const kindLabel = set && set.kind !== 'WORK' ? KINDS[set.kind] : null;
  return {
    weight,
    min,
    max,
    effort,
    loadLabel,
    repsLabel,
    kindLabel,
    notes: set?.notes,
    warmup: set?.kind === 'WARMUP',
    top: set?.kind === 'TOP',
    fromTop:
      load?.mode === 'PERCENT_TOP'
        ? { percent: load.amount, increment: load.increment ?? 2.5 }
        : null,
    text: [
      kindLabel,
      loadLabel,
      repsLabel && `${repsLabel} ${unit || 'reps'}`,
      effort && `${effort.kind} ${n(effort.value)}`,
      set?.notes,
    ]
      .filter(Boolean)
      .join(' · '),
  };
}

/** The kilometres of a cardio exercise live in its load in words: «5 km». */
export const kmOf = (hint?: string | null) =>
  /^([\d.,]+)\s*km$/i.exec(hint?.trim() ?? '')?.[1] ?? '';

export type EffortMethod = 'RIR' | 'RPE' | 'NONE';
export type LoadUnit = PrescribedLoad['unit'];

/** One row per set. Programs saved before the set-by-set editor are expanded from their summary. */
export function rowsOf(exercise: ProgramExercise): SetTarget[] {
  const shared = exercise.prescription?.load ?? null;
  if (exercise.prescription?.sets?.length)
    return exercise.prescription.sets.map((set) => ({ ...set, load: set.load ?? shared }));
  const reps = exercise.repsMin ?? exercise.repsMax;
  const repsMax =
    exercise.repsMax != null && reps != null && exercise.repsMax > reps ? exercise.repsMax : null;
  return Array.from({ length: Math.max(1, exercise.sets) }, () => ({
    kind: 'WORK' as const,
    reps,
    repsMax,
    rpe: exercise.targetRpe,
    rir: exercise.targetRpe != null ? null : exercise.targetRir,
    load: shared,
    notes: null,
  }));
}

/** Stores the rows and keeps the summary columns (sets, rep range, effort) in step with them. */
export function withRows(exercise: ProgramExercise, rows: SetTarget[]): ProgramExercise {
  const work = rows.filter((row) => row.kind !== 'WARMUP');
  const counted = (work.length ? work : rows).filter((row) => row.reps != null);
  const first = work[0] ?? rows[0];
  return {
    ...exercise,
    sets: rows.length,
    repsMin: counted.length ? Math.min(...counted.map((row) => row.reps!)) : null,
    repsMax: counted.length ? Math.max(...counted.map((row) => row.repsMax ?? row.reps!)) : null,
    targetRpe: first?.rpe ?? null,
    // The summary column holds whole numbers; each set keeps its half.
    targetRir: first?.rpe != null || first?.rir == null ? null : Math.round(first.rir),
    prescription: { load: null, sets: rows },
  };
}

/** "8" or "12-15". Returns undefined while the text is not a valid target yet. */
export function parseReps(
  text: string,
  unit: DoseUnit = '',
): Pick<SetTarget, 'reps' | 'repsMax'> | undefined {
  const clock = unit === 's' && /^(\d{1,2}):([0-5]\d)$/.exec(text.trim());
  if (clock && Number(clock[1]) <= 10)
    return { reps: Number(clock[1]) * 60 + Number(clock[2]) || null, repsMax: null };
  const value = unit
    ? text.trim().replace(unit === 's' ? /\s*(s|seg|segundos)$/i : /\s*(m|min|minutos|')$/i, '')
    : text.trim();
  if (!value) return { reps: null, repsMax: null };
  const match = /^(\d{1,3})(?:\s*[-–a]\s*(\d{1,3}))?$/.exec(value);
  if (!match) return undefined;
  const max = DOSE_MAX[unit];
  const reps = Number(match[1]);
  const repsMax = match[2] ? Number(match[2]) : null;
  if (reps < 1 || reps > max || (repsMax != null && (repsMax <= reps || repsMax > max)))
    return undefined;
  return { reps, repsMax };
}

export const repsText = (set: Pick<SetTarget, 'reps' | 'repsMax'>) =>
  set.reps == null ? '' : set.repsMax != null ? `${set.reps}-${set.repsMax}` : String(set.reps);

const LIFTS = { squat: 'sentadilla', bench: 'banca', deadlift: 'peso muerto' };
const eachText = (load: PrescribedLoad, compact: boolean) =>
  load.unit !== 'EACH' ? '' : compact ? '/manc.' : ' por mancuerna';
/** Compact is for the week grid: the lift a percentage refers to stays in the day's editor. */
function shortLoad(load: PrescribedLoad | null, compact = false): string {
  if (!load) return '';
  const each = eachText(load, compact);
  if (load.mode === 'KG') return `${n(load.amount)} kg${each}`;
  if (load.mode === 'PERCENT_TOP') return topShareText(load.amount);
  const resolved = load.resolvedKg != null ? ` (${n(load.resolvedKg)} kg${each})` : '';
  if (compact) return `${n(load.amount)} %${resolved}`;
  // With its kilos worked out, the lift it comes from adds nothing.
  return `${n(load.amount)} % TM${resolved || ` de ${LIFTS[load.lift ?? 'squat']}`}`;
}
const effortText = (set: SetTarget) =>
  set.rpe != null ? `RPE ${n(set.rpe)}` : set.rir != null ? `RIR ${n(set.rir)}` : '';

/** "12/10/8", or the single value when every set shares it. */
const perSet = (values: string[]) =>
  values.every((value) => value === values[0]) ? values[0] : values.join('/');
/** "RIR 2/1/0": the method once when every set uses the same one. */
function effortList(sets: SetTarget[]): string {
  const texts = sets.map(effortText);
  if (texts.every((text) => !text)) return '';
  const method = sets.every((set) => set.rpe != null)
    ? 'RPE'
    : sets.every((set) => set.rpe == null && set.rir != null)
      ? 'RIR'
      : null;
  if (!method) return perSet(texts.map((text) => text || '–'));
  return `${method} ${perSet(sets.map((set) => n((method === 'RPE' ? set.rpe : set.rir)!)))}`;
}
/** "50/55/60 kg": the unit once when every set is plain kilos. */
function loadList(sets: SetTarget[], compact: boolean): string {
  const loads = sets.map((set) => set.load);
  if (loads.every((load) => !load)) return '';
  const first = loads[0];
  if (first && loads.every((load) => load?.mode === 'KG' && load.unit === first.unit))
    return `${perSet(loads.map((load) => n(load!.amount)))} kg${eachText(first, compact)}`;
  return perSet(loads.map((load) => shortLoad(load, compact) || '–'));
}

/** The week grid's one-glance dose: "4 × 8", "3 × 12/10/8" or "3 series". */
export function doseText(exercise: ProgramExercise): string {
  return withUnit(plainDose(exercise), exercise);
}
function plainDose(exercise: ProgramExercise): string {
  const rows = rowsOf(exercise);
  // A top set with its back-offs reads as such ("1 × 2 top + 2 × 2 back-off"), never as "3 × 2".
  if (rows.some((row) => row.kind !== rows[0].kind) && rows.every((row) => row.reps != null)) {
    const runs: SetTarget[][] = [];
    rows.forEach((row) => {
      const run = runs[runs.length - 1];
      if (run && run[0].kind === row.kind) run.push(row);
      else runs.push([row]);
    });
    const tag = { WORK: '', TOP: ' top', BACKOFF: ' back-off', WARMUP: ' cal.' } as const;
    return runs
      .map(
        (run) =>
          `${run.length} × ${perSet(run.map((row) => repsText(row).replace('-', '–')))}${tag[run[0].kind]}`,
      )
      .join(' + ');
  }
  // «8–12/6/6» cannot be read: with a range among them, each run of equal sets says its own.
  const texts = rows.map((row) => repsText(row).replace('-', '–'));
  if (
    rows.every((row) => row.reps != null) &&
    texts.some((text) => text.includes('–')) &&
    texts.some((text) => text !== texts[0])
  ) {
    const runs: { text: string; n: number }[] = [];
    for (const text of texts)
      if (runs.at(-1)?.text === text) runs.at(-1)!.n++;
      else runs.push({ text, n: 1 });
    return runs.map((run) => `${run.n} × ${run.text}`).join(' + ');
  }
  const reps = rows.every((row) => row.reps != null)
    ? perSet(rows.map((row) => repsText(row).replace('-', '–')))
    : '';
  return reps
    ? `${rows.length} × ${reps}`
    : `${rows.length} ${rows.length === 1 ? 'serie' : 'series'}`;
}

/**
 * The program without the kilos a publication worked out: from here on it is a draft, and its
 * percentages follow the training max of today. The same one when it had none.
 */
export function dropKilos(program: Program): Program {
  let found = false;
  const bare = (load: PrescribedLoad | null | undefined) => {
    if (load?.resolvedKg == null && load?.referenceKg == null && !load?.referenceDate) return load;
    found = true;
    return { ...load!, referenceKg: null, resolvedKg: null, referenceDate: null };
  };
  const days = program.days.map((day) => ({
    ...day,
    exercises: day.exercises.map((exercise) =>
      exercise.prescription
        ? {
            ...exercise,
            prescription: {
              ...exercise.prescription,
              load: bare(exercise.prescription.load),
              sets: exercise.prescription.sets?.map((set) => ({
                ...set,
                load: bare(set.load) ?? null,
              })),
            },
          }
        : exercise,
    ),
  }));
  return found ? { ...program, days } : program;
}

/**
 * The exercise with the kilos of each percentage of the TM worked out from the athlete's maxes and
 * rounded to its plates, for a week whose loads were never resolved (a draft, or saved before).
 */
export function withKilos(
  exercise: ProgramExercise,
  maxes: Partial<Record<string, number | null>>,
): ProgramExercise {
  if (!exercise.prescription) return exercise;
  // Without sets written out, all of them carry the shared load.
  const sets = exercise.prescription.sets ?? [];
  const kilos = (load: PrescribedLoad | null | undefined) => {
    if (!load || load.mode !== 'PERCENT_TM' || load.resolvedKg != null) return load;
    const max = maxes[load.lift ?? ''];
    if (!max) return load;
    const step = load.increment ?? 2.5;
    return { ...load, resolvedKg: Math.round((max * load.amount) / 100 / step) * step };
  };
  const shared = kilos(exercise.prescription.load) ?? null;
  const resolved = sets.map((set) => ({ ...set, load: kilos(set.load) ?? null }));
  // A back-off at a share of the top set follows the top set's kilos.
  const topKg = resolved.find((set) => set.kind === 'TOP')?.load ?? shared;
  const top = topKg?.mode === 'KG' ? topKg.amount : (topKg?.resolvedKg ?? null);
  return {
    ...exercise,
    prescription: {
      ...exercise.prescription,
      load: shared,
      sets:
        exercise.prescription.sets &&
        resolved.map((set) => {
          const load = set.load;
          if (load?.mode !== 'PERCENT_TOP' || load.resolvedKg != null || top == null) return set;
          const step = load.increment ?? 2.5;
          return {
            ...set,
            load: { ...load, resolvedKg: Math.round((top * load.amount) / 100 / step) * step },
          };
        }),
    },
  };
}

/**
 * The week grid's line: the dose plus the intensity, so a block reads without opening each exercise
 * ("4 × 4 · 82,5 % · RPE 8", "3 × 10–12 · 60 kg · RIR 2"). Differing sets show their range.
 */
export function gridText(exercise: ProgramExercise): string {
  // A narrow column breaks between figures, never between a figure and its unit.
  return gridDose(exercise)
    .replace(/ (?=(?:kg(?:\/[^ )]+)?|%|×|·)(?:[ )]|$))/g, '\u00a0')
    .replace(/(×|RPE|RIR) (?=\d)/g, '$1\u00a0');
}
function gridDose(exercise: ProgramExercise): string {
  const rows = rowsOf(exercise);
  const loads = rows.map((row) => row.load).filter((load): load is PrescribedLoad => !!load);
  const range = (values: number[]) => {
    const lo = Math.min(...values);
    const hi = Math.max(...values);
    return lo === hi ? n(lo) : `${n(lo)}–${n(hi)}`;
  };
  const sameMode = loads.length > 0 && loads.every((load) => load.mode === loads[0].mode);
  const kilos = loads.map((l) => l.resolvedKg).filter((kg): kg is number => kg != null);
  const load = !sameMode
    ? ''
    : loads[0].mode === 'KG'
      ? `${range(loads.map((l) => l.amount))} kg${eachText(loads[0], true)}`
      : loads[0].mode === 'PERCENT_TM' && kilos.length === loads.length
        ? `${range(kilos)} kg (${range(loads.map((l) => l.amount))} %)`
        : `${range(loads.map((l) => l.amount))} %`;
  // Mixed loads (a top set and its back-offs) still read in kilos when every set has them.
  const setKilos = rows.map((row) =>
    row.load?.mode === 'KG' ? row.load.amount : (row.load?.resolvedKg ?? null),
  );
  const mixed =
    !sameMode && setKilos.length > 0 && setKilos.every((kg) => kg != null)
      ? `${[...new Set(setKilos.map((kg) => n(kg!)))].join(' / ')} kg`
      : '';
  const rpe = rows.map((row) => row.rpe).filter((v): v is number => v != null);
  const rir = rows.map((row) => row.rir).filter((v): v is number => v != null);
  const effort = rpe.length ? `RPE ${range(rpe)}` : rir.length ? `RIR ${range(rir)}` : '';
  // A top set and its back-offs, published or not, read each part with its own kilos:
  // «1 × 2 top 185 + 2 × 4 back-off 170 kg», never a range that hides which weight goes where.
  if (rows.some((row) => row.kind !== rows[0].kind) && setKilos.every((kg) => kg != null)) {
    const runs: { kind: SetTarget['kind']; rows: SetTarget[]; kg: number[] }[] = [];
    rows.forEach((row, i) => {
      const run = runs[runs.length - 1];
      if (run && run.kind === row.kind) {
        run.rows.push(row);
        run.kg.push(setKilos[i]!);
      } else runs.push({ kind: row.kind, rows: [row], kg: [setKilos[i]!] });
    });
    const tag = { WORK: '', TOP: ' top', BACKOFF: ' back-off', WARMUP: ' cal.' } as const;
    const dose = runs
      .map(
        (run) =>
          `${run.rows.length} × ${perSet(run.rows.map((row) => repsText(row).replace('-', '–')))}${tag[run.kind]} ${perSet(run.kg.map(n))}`,
      )
      .join(' + ');
    return [withUnit(`${dose} kg`, exercise), effort].filter(Boolean).join(' · ');
  }
  return [doseText(exercise), load || mixed || exercise.loadHint, effort]
    .filter(Boolean)
    .join(' · ');
}

/**
 * What the athlete reads. Equal sets are one group ("4 × 8 · RIR 2 · 65 kg"), a top set and its
 * back-offs add up ("1 × 5 + 2 × 8"), and a ladder lists what changes set by set
 * ("3 × 12/10/8 · RIR 2/1/0 · 50 kg").
 */
export function protocolText(exercise: ProgramExercise, compact = false): string {
  return withUnit(protocol(exercise, compact), exercise);
}
function protocol(exercise: ProgramExercise, compact: boolean): string {
  const rows = rowsOf(exercise);
  const efforts = rows.map(effortText);
  const loads = rows.map((row) => shortLoad(row.load, compact));
  const sameEffort = efforts.every((value) => value === efforts[0]);
  const sameLoad = loads.every((value) => value === loads[0]);
  // Runs of the same kind of set, each split into groups of identical consecutive sets.
  const runs: { kind: SetTarget['kind']; sets: SetTarget[]; groups: SetTarget[][] }[] = [];
  rows.forEach((row, i) => {
    const key = [repsText(row), sameLoad ? '' : loads[i], sameEffort ? '' : efforts[i]].join('|');
    let run = runs[runs.length - 1];
    if (run?.kind !== row.kind) runs.push((run = { kind: row.kind, sets: [], groups: [] }));
    const group = run.groups[run.groups.length - 1];
    const previous = group?.[0];
    const previousKey =
      previous &&
      [
        repsText(previous),
        sameLoad ? '' : shortLoad(previous.load, compact),
        sameEffort ? '' : effortText(previous),
      ].join('|');
    if (group && previousKey === key) group.push(row);
    else run.groups.push([row]);
    run.sets.push(row);
  });
  const dose = (sets: SetTarget[]) => {
    const reps = perSet(sets.map((set) => repsText(set).replace('-', '–')));
    return reps
      ? `${sets.length} × ${reps}`
      : `${sets.length} ${sets.length === 1 ? 'serie' : 'series'}`;
  };
  const ladder = (run: (typeof runs)[number]) =>
    run.sets.every((set) => set.reps != null) &&
    run.groups.length > 1 &&
    (run.groups.length > 2 || run.groups.every((group) => group.length === 1));
  const kindOf = (run: (typeof runs)[number]) =>
    run.kind !== 'WORK' ? `de ${KINDS[run.kind].toLowerCase()}` : '';

  if (runs.length === 1 && ladder(runs[0])) {
    const [run] = runs;
    return [
      [dose(run.sets), kindOf(run)].filter(Boolean).join(' '),
      effortList(run.sets),
      loadList(run.sets, compact) || exercise.loadHint,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  const part = (sets: SetTarget[], run: (typeof runs)[number]) => {
    const load = sameLoad ? '' : loadList(sets, compact);
    const effort = sameEffort ? '' : effortList(sets);
    return [dose(sets), kindOf(run), load && `con ${load}`, effort && `(${effort})`]
      .filter(Boolean)
      .join(' ');
  };
  const sets = runs
    .flatMap((run) =>
      ladder(run) ? [part(run.sets, run)] : run.groups.map((group) => part(group, run)),
    )
    .join(' + ');
  return [sets, sameEffort && efforts[0], (sameLoad && loads[0]) || exercise.loadHint]
    .filter(Boolean)
    .join(' · ');
}

/** Dumbbells and kettlebells follow the coach's preference; everything else is the total load. */
export const unitFor = (equipment: string | undefined, dumbbell: LoadUnit): LoadUnit =>
  equipment === 'mancuernas' || equipment === 'kettlebell' ? dumbbell : 'TOTAL';

/** The method the effort column shows: what the rows already use, else the coach's preference. */
export function effortOf(rows: SetTarget[], preferred: EffortMethod): EffortMethod {
  // Trained without an effort target: whatever a copied session brought is not shown, nor sent.
  if (preferred === 'NONE') return 'NONE';
  if (rows.some((row) => row.rpe != null)) return 'RPE';
  if (rows.some((row) => row.rir != null)) return 'RIR';
  return preferred;
}
