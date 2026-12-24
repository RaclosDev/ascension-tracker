import { SwapExercise } from './SwapExercise';
import { useContext, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { ChevronDown, GripVertical, MoreHorizontal, Plus, TriangleAlert, X } from 'lucide-react';
import type { DraggableProvided } from '@hello-pangea/dnd';
import '../../../styles/coach-athlete.css';
import type { PrescribedLoad, ProgramExercise, SetTarget } from '@/lib/coach/coachPrograms';
import {
  effortOf,
  parseReps,
  repsText,
  rowsOf,
  topShareText,
  withRows,
} from '@/lib/coach/prescription';
import { restLabel } from '@/lib/coach/today';
import type { RecentSet } from '@/lib/workout/types';
import type { ExerciseUse } from '@/lib/coach/exerciseHistory';

type ExerciseUseRecent = ExerciseUse['recent'];
import { doseUnit, type DoseUnit } from '@/lib/workout/hold';
import { gridText, kmOf, withKilos, type EffortMethod } from '@/lib/coach/prescription';
import { AthleteHistory, usePrescribing } from './prescribing';
import { useShowsStrength } from '@/lib/coach/terms';
import { Select } from '@/components/ui/select';
import { GRIPS, MACHINES, VariantChip } from './VariantChip';
import { BASE_EXERCISES, useExerciseCatalog } from '@/lib/workout/exercises';
import { formatAmount } from '../../../utils/formatNumber';
import { who } from '@/lib/coach/who';
import { ExerciseStill } from '@/components/workout/ExerciseStill';

const MAX_SETS = 20;
const KINDS: { value: SetTarget['kind']; label: string; tag: string }[] = [
  { value: 'WORK', label: 'Serie de trabajo', tag: '' },
  { value: 'WARMUP', label: 'Calentamiento', tag: 'C' },
  { value: 'TOP', label: 'Top set', tag: 'Top' },
  { value: 'BACKOFF', label: 'Back-off', tag: 'B' },
];
const LIFTS = { squat: 'sentadilla', bench: 'banca', deadlift: 'peso muerto' } as const;
type Lift = keyof typeof LIFTS;

/** Parses a cell; `undefined` means "not a valid value yet", so the row keeps what it had. */
const numberIn = (min: number, max: number, step: number) => (text: string) => {
  const value = text.trim().replace(',', '.');
  if (!value) return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) return undefined;
  return Math.abs(number / step - Math.round(number / step)) < 1e-9 ? number : undefined;
};
/** Rest typed as seconds ("90"), minutes and seconds ("2:00") or minutes ("2 min"). */
const parseRest = (text: string) => {
  const value = text.trim().toLowerCase().replace(',', '.');
  if (!value) return null;
  const clock = /^(\d{1,2}):([0-5]\d)$/.exec(value);
  const minutes = /^(\d+(?:\.\d+)?)\s*(?:m|min|minutos?)$/.exec(value);
  const seconds = /^(\d+)\s*(?:s|seg|segundos?)?$/.exec(value);
  const total = clock
    ? Number(clock[1]) * 60 + Number(clock[2])
    : minutes
      ? Math.round(Number(minutes[1]) * 60)
      : seconds
        ? Number(seconds[1])
        : NaN;
  return Number.isFinite(total) && total <= 900 ? total : undefined;
};
/** Figures a coach rarely means: worth a second look before the athlete sees them. */
function odd(rows: SetTarget[], timed: boolean): string | null {
  const kilos = Math.max(0, ...rows.map((row) => (row.load?.mode === 'KG' ? row.load.amount : 0)));
  const percent = Math.max(
    0,
    ...rows.map((row) => (row.load?.mode === 'PERCENT_TM' ? row.load.amount : 0)),
  );
  const reps = Math.max(0, ...rows.map((row) => row.reps ?? 0));
  if (kilos > 400)
    return `${comma(kilos)} kg es una carga poco habitual: revísala antes de publicar.`;
  if (percent > 105)
    return `${comma(percent)} % del TM es más que su máximo: revísalo antes de publicar.`;
  if (reps > 30 && !timed)
    return `${reps} repeticiones es mucho para una serie: revísalo antes de publicar.`;
  return null;
}

/** What each percentage comes to in kilos with the athlete's training max, as it will be published. */
function Kilos({ rows, lift, increment }: { rows: SetTarget[]; lift: Lift; increment: number }) {
  const { maxOf, planningSomeone } = usePrescribing();
  const now = maxOf(lift);
  // Already given to the athlete, it says the kilos they have, from the training max of that day.
  const kept = planningSomeone
    ? rows.find((row) => row.load?.mode === 'PERCENT_TM' && row.load.resolvedKg != null)
    : undefined;
  const max = kept?.load?.referenceKg ?? now;
  const name = { squat: 'sentadilla', bench: 'banca', deadlift: 'peso muerto' }[lift] ?? lift;
  const percents = [
    ...new Set(rows.flatMap((row) => (row.load?.mode === 'PERCENT_TM' ? [row.load.amount] : []))),
  ];
  if (max == null && !planningSomeone) return null;
  if (max == null)
    return (
      <p className="set-kilos" data-missing>
        Sin TM (máximo de entrenamiento) de {name}: ponlo en Powerlifting › Resumen para ver los
        kilos y poder publicar.
      </p>
    );
  if (percents.length === 0) return null;
  const kilos = (percent: number) =>
    comma(Math.round((max * percent) / 100 / increment) * increment);
  // A back-off hangs from the top set: its kilos are a share of the top set's percentage.
  // Worked out from the top set's rounded kilos, as the athlete's app does.
  const backOff = (topPercent: number, share: number) => {
    const topKilos = Math.round((max * topPercent) / 100 / increment) * increment;
    return comma(Math.round((topKilos * share) / 100 / increment) * increment);
  };
  const top = rows.find((row) => row.kind === 'TOP' && row.load?.mode === 'PERCENT_TM')?.load;
  const shares = top
    ? [
        ...new Set(
          rows.flatMap((row) => (row.load?.mode === 'PERCENT_TOP' ? [row.load.amount] : [])),
        ),
      ]
    : [];
  return (
    <p className="set-kilos">
      {[
        ...percents.map((percent) => `${comma(percent)} % = ${kilos(percent)} kg`),
        ...shares.map(
          (share) =>
            `back-off −${comma(100 - share)} % ≈ ${backOff(top?.amount ?? 0, share)} kg, sigue al top que haga`,
        ),
      ].join(' · ')}
      <span>
        {' '}
        · TM {comma(max)} kg{now != null && now !== max && ` (ahora ${comma(now)})`}, redondeo{' '}
        {comma(increment)} kg
      </span>
    </p>
  );
}

/** RPE and RIR read the same effort from two ends: RPE 8 is two reps in reserve. */
const convert = (rows: SetTarget[], to: 'RPE' | 'RIR'): SetTarget[] =>
  rows.map((row) =>
    to === 'RPE'
      ? {
          ...row,
          rpe: row.rpe ?? (row.rir == null ? null : Math.min(10, Math.max(1, 10 - row.rir))),
          rir: null,
        }
      : {
          ...row,
          rir: row.rir ?? (row.rpe == null ? null : Math.min(10, Math.max(0, 10 - row.rpe))),
          rpe: null,
        },
  );

const HINTS = {
  reps: 'Repeticiones: un número o un rango de menor a mayor (8-10), hasta 100.',
  s: 'Segundos: un número (45), un rango (30-45) o minutos (1:30), hasta 10 minutos.',
  min: 'Minutos: un número (30) o un rango (20-30), hasta 600.',
  km: 'Distancia en kilómetros, hasta 500.',
  RIR: 'RIR: de 0 a 10, con medios puntos (2,5). Para pautarlo en RPE escribe «RPE 8».',
  RPE: 'RPE: de 1 a 10, con medios puntos (7,5). Para pautarlo en RIR escribe «RIR 2».',
  KG: 'Carga: hasta 2000, de 0,25 en 0,25.',
  PERCENT_TM: 'Porcentaje: solo el número, hasta 200, de 0,25 en 0,25.',
  rest: 'Descanso: segundos (90) o minutos (2:00), hasta 15 minutos.',
};
const REPS = { '': 'Reps', s: 'Seg', min: 'Min' } as const;
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

function Cell<T>({
  label,
  text,
  parse,
  onCommit,
  onEnter,
  onRestore,
  onKeyDown,
  numeric,
  cell,
  hint,
  onProblem,
  told,
  className = 'set-cell',
  placeholder = '–',
}: {
  label: string;
  text: string;
  parse: (text: string) => T | undefined;
  onCommit: (value: T) => void;
  onEnter: () => void;
  /** Puts back what the exercise held when the cell was entered, half-typed figures included. */
  onRestore: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
  numeric?: boolean;
  cell?: string;
  /** What a valid value looks like; shown while the typed text cannot be read. */
  hint: string;
  onProblem: (hint: string | null) => void;
  /** Whether the exercise still says what is wrong: the red border goes when the words do. */
  told: boolean;
  className?: string;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  /** Left with something unreadable: the box stays marked until it is touched again. */
  const [refused, setRefused] = useState(false);
  return (
    <input
      className={className}
      aria-label={label}
      placeholder={placeholder}
      aria-invalid={(refused && told) || (draft != null && parse(draft) === undefined) || undefined}
      data-cell={cell}
      inputMode={numeric ? 'decimal' : 'text'}
      autoComplete="off"
      value={draft ?? text}
      onFocus={(event) => {
        onEnter();
        setRefused(false);
        event.target.select();
      }}
      onChange={(event) => {
        setDraft(event.target.value);
        const value = parse(event.target.value);
        onProblem(value === undefined ? hint : null);
        // «82,3» went through 82: what cannot be read must not leave its beginning in the plan.
        if (value === undefined) onRestore();
        else onCommit(value);
      }}
      onBlur={() => {
        // A value that cannot be read is not kept: say so, instead of putting the old one back in silence.
        const rejected = draft != null && parse(draft) === undefined;
        setDraft(null);
        setRefused(rejected);
        onProblem(rejected ? `«${draft.trim()}» no vale. ${hint}` : null);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') {
          // The next cell waits until this one can be read.
          if (
            draft != null &&
            parse(draft) === undefined &&
            /^(Enter|Arrow(Up|Down))$/.test(event.key)
          )
            return event.preventDefault();
          return onKeyDown(event);
        }
        // Escape undoes what was being typed; a second one leaves the cell. Neither closes the day.
        event.preventDefault();
        event.stopPropagation();
        if (draft == null) return event.currentTarget.blur();
        onRestore();
        setDraft(null);
        onProblem(null);
      }}
    />
  );
}

/** Decimals the Spanish way in every cell (82,5); typing a point or a comma both work. */
const comma = (value: string | number) => String(value).replace('.', ',');

/** What the athlete did in one set, laid out in the same cells as the prescription beside it. */
function PastSet({
  set,
  effort,
  index,
  cardio = false,
}: {
  set?: RecentSet;
  effort: EffortMethod;
  index: number;
  cardio?: boolean;
}) {
  // The other scale read in this column's own: RIR 2 is RPE 8.
  const turned = (value?: string | number | null) => {
    const n = Number(String(value ?? '').replace(',', '.') || NaN);
    return Number.isFinite(n) ? Math.max(0, 10 - n) : undefined;
  };
  const effortValue =
    effort === 'RPE' ? set?.rpe || turned(set?.rir) : set?.rir || turned(set?.rpe);
  const cells = [
    cardio ? set?.duration : set?.reps,
    ...(effort === 'NONE' ? [] : [effortValue]),
    cardio ? set?.distance : set?.weight,
  ];
  return (
    <span
      className="contents"
      role="group"
      aria-label={
        set
          ? `Última vez, serie ${index + 1}: ${[set.weight && `${formatAmount(set.weight)} kg`, set.reps && `${set.reps} reps`, set.duration && `${set.duration} min`, set.distance && `${set.distance} km`, set.rpe && `RPE ${set.rpe}`, set.rir && `RIR ${set.rir}`].filter(Boolean).join(', ')}`
          : `Última vez, serie ${index + 1}: no la hizo`
      }
    >
      {cells.map((value, j) => (
        <span
          key={j}
          className="set-past"
          data-first={j === 0 ? '' : undefined}
          data-none={value != null && value !== '' ? undefined : ''}
          aria-hidden
        >
          {value != null && value !== '' ? comma(value) : '–'}
        </span>
      ))}
    </span>
  );
}

/** The athlete's latest sessions with this exercise: top load as a bar, reps beside it. */
function Trend({
  sessions,
  hidden,
  effort,
  unit,
}: {
  sessions: NonNullable<ExerciseUseRecent>;
  hidden: boolean;
  /** The exercise's own effort column, so a past session reads in the same columns as the last one. */
  effort: EffortMethod;
  unit: DoseUnit;
}) {
  const cardio = unit === 'min';
  const rows = sessions.map((session) => {
    const weights = session.sets.map((set) => Number(cardio ? set.distance : set.weight) || 0);
    return {
      date: session.date,
      top: Math.max(0, ...weights),
      low: Math.min(...weights),
      reps: session.sets.map((set) => (cardio ? set.duration : set.reps) || '–').join(' · '),
    };
  });
  const max = Math.max(...rows.map((row) => row.top));
  // One past session opened set by set, beside the list.
  const [openDate, setOpenDate] = useState<number | null>(null);
  const opened = sessions.find((session) => session.date === openDate);
  return (
    <aside
      className="set-trend"
      hidden={hidden}
      data-open={opened ? '' : undefined}
      aria-label="Últimas sesiones con este ejercicio"
    >
      <div className="set-trend-list">
        <h4 title="Pulsa una sesión para verla serie a serie">Últimas sesiones</h4>
        <ol>
          {rows.map((row) => (
            <li key={row.date}>
              <button
                type="button"
                aria-pressed={row.date === openDate}
                onClick={() => setOpenDate(row.date === openDate ? null : row.date)}
              >
                <time>{format(row.date, 'd MMM', { locale: es })}</time>
                <span className="set-trend-bar" aria-hidden="true">
                  <i style={{ width: max > 0 ? `${Math.max(4, (row.top / max) * 100)}%` : 0 }} />
                </span>
                <b>
                  {row.top > 0
                    ? `${row.low !== row.top ? `${formatAmount(row.low)}–` : ''}${formatAmount(row.top)} ${cardio ? 'km' : 'kg'}`
                    : cardio
                      ? ''
                      : 'Sin carga'}
                </b>
                <small>
                  {row.reps} {unit || (row.reps === '1' ? 'rep' : 'reps')}
                </small>
              </button>
            </li>
          ))}
        </ol>
      </div>
      {opened && (
        <div
          className="set-trend-detail"
          role="group"
          aria-label={`Lo que hizo el ${format(opened.date, "d 'de' MMMM", { locale: es })}, serie a serie`}
        >
          <div className="set-trend-sides">
            <span>Hizo el {format(opened.date, 'd MMM', { locale: es })}</span>
            <button type="button" aria-label="Cerrar la sesión" onClick={() => setOpenDate(null)}>
              <X size={14} aria-hidden />
            </button>
          </div>
          <div className="set-trend-grid set-trend-head" aria-hidden>
            <span>{REPS[unit]}</span>
            {effort !== 'NONE' && <span>{effort}</span>}
            <span>{cardio ? 'km' : 'kg'}</span>
          </div>
          {opened.sets.map((set, i) => (
            <div key={i} className="set-trend-grid">
              <PastSet set={set} effort={effort} index={i} cardio={cardio} />
            </div>
          ))}
          {(opened.variant?.grip || opened.variant?.machine) && (
            <p>{[opened.variant.machine, opened.variant.grip].filter(Boolean).join(' · ')}</p>
          )}
        </div>
      )}
    </aside>
  );
}

export function ExerciseRow({
  drag,
  index,
  exercise,
  onChange,
  onRemove,
  send,
  day,
  onSuperset,
  compact,
  detail,
  expanded,
  onSwapped,
}: {
  drag: DraggableProvided;
  index: number;
  exercise: ProgramExercise;
  onChange: (next: ProgramExercise) => void;
  onRemove: () => void;
  /** Week editor only: the other weekdays this exercise can be copied or moved to. */
  send?: { days: { value: number; label: string }[]; onSend: (to: number, move: boolean) => void };
  /** Every exercise of the session, this one included: the ones it can be paired with. */
  day: ProgramExercise[];
  /** Pairs this exercise with another of the session, by position; null undoes it. */
  onSuperset: (partner: number | null) => void;
  /** One line per exercise: equal sets are typed once and the set-by-set grid opens on demand. */
  compact?: boolean;
  /** With room to spare: set by set from the start, beside what the athlete did last time. */
  detail?: boolean;
  /** Open while it is the one being worked on; the coach can still fold or unfold it by hand. */
  expanded?: boolean;
  /** Another exercise is about to take its place. */
  onSwapped?: () => void;
}) {
  const name = exercise.exerciseName || exercise.exerciseId;
  const prefs = usePrescribing();
  // Without strength tools there is nowhere to write the TM, and a percentage could never be published.
  const strength = useShowsStrength();
  // A plank is held for seconds and a run lasts minutes: the same boxes, read in their own unit.
  const unitOfDose = doseUnit(exercise);
  const cardio = unitOfDose === 'min';
  const km = kmOf(exercise.loadHint);
  // The same GIF the exercise shows everywhere else: quicker to spot than the name.
  const catalog = useExerciseCatalog().data;
  const gif = [...BASE_EXERCISES, ...(catalog ?? [])].find(
    (e) => e.id === exercise.exerciseId,
  )?.gifUrl;
  const vetoed = prefs.avoidedOf(exercise.exerciseId);
  const card = useRef<HTMLLIElement | null>(null);
  const optionsId = useId();
  const [options, setOptions] = useState(false);
  const [open, setOpen] = useState(expanded ?? (!compact || !!detail));
  const [wasExpanded, setWasExpanded] = useState(expanded);
  if (expanded !== wasExpanded) {
    setWasExpanded(expanded);
    setOpen(!!expanded);
  }
  // Grip and machine only matter for some exercises: two empty tags on every card were noise.
  const [variants, setVariants] = useState(false);
  const askVariant = variants || !!exercise.variantGrip || !!exercise.variantMachine;
  const use = useContext(AthleteHistory).find((item) => item.exerciseId === exercise.exerciseId);
  const last = use?.last;
  const versus = !!detail && !!last;
  // Picked from the week above: it may be further down the session than what is on screen. The one
  // already open on arrival stays put, or the week above it would scroll out of sight.
  const was = useRef(expanded);
  useEffect(() => {
    if (was.current === expanded) return;
    was.current = expanded;
    if (expanded && detail) card.current?.scrollIntoView?.({ block: 'nearest' });
  }, [expanded, detail]);
  const folded = !!compact && !open;
  const [openSet, setOpenSet] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState<Pick<PrescribedLoad, 'mode' | 'lift' | 'increment'>>();
  const [sendTo, setSendTo] = useState(send?.days[0]?.value ?? 1);

  const partner =
    exercise.supersetGroup == null
      ? -1
      : day.findIndex((other, j) => j !== index && other.supersetGroup === exercise.supersetGroup);
  const rows = rowsOf(exercise);
  // Each exercise keeps its own scale: the main lift in RPE, the accessories in RIR, in one session.
  const [pendingEffort, setPendingEffort] = useState<'RPE' | 'RIR'>();
  // A coach who does not prescribe effort still sees (and can clear) an effort the sets carry.
  const carried = rows.some((row) => row.rpe != null || row.rir != null);
  const effort: EffortMethod =
    prefs.effort === 'NONE' && !carried
      ? 'NONE'
      : (pendingEffort ?? effortOf(rows, prefs.effort === 'NONE' ? 'RIR' : prefs.effort));
  const setEffort = (to: 'RPE' | 'RIR') => {
    setPendingEffort(to);
    if (to !== effort) commit(convert(rows, to));
  };
  /** «RIR 2» typed in an RPE column switches the exercise to RIR, as a coach would write it. */
  const parseEffort = (text: string): Partial<SetTarget> | null | undefined => {
    const prefixed = /^\s*(rpe|rir)\s*(.*)$/i.exec(text);
    const scale = (prefixed ? prefixed[1].toUpperCase() : effort) as 'RPE' | 'RIR';
    const rest = prefixed ? prefixed[2] : text;
    if (prefixed && !rest.trim()) return undefined;
    const value = (scale === 'RPE' ? numberIn(1, 10, 0.5) : numberIn(0, 10, 0.5))(rest);
    if (value === undefined) return undefined;
    return scale === 'RPE' ? { rpe: value, rir: null } : { rir: value, rpe: null };
  };
  // A back-off taken from the top set has its own load; the exercise's comes from the other sets.
  const fromTop = (row: SetTarget) => row.load?.mode === 'PERCENT_TOP';
  const shape = rows.find((row) => row.load && !fromTop(row))?.load ?? null;
  // An empty competition lift starts in % of the athlete's TM; any load already typed decides.
  const basic = shape ? undefined : prefs.percentLiftOf(exercise.exerciseId);
  const mode = (pending?.mode ?? shape?.mode ?? (basic ? 'PERCENT_TM' : 'KG')) as
    'KG' | 'PERCENT_TM';
  const lift = (pending?.lift ?? shape?.lift ?? basic ?? 'squat') as Lift;
  const increment = pending?.increment ?? shape?.increment ?? 2.5;
  const unit = shape?.unit ?? prefs.unitOf(exercise.exerciseId);
  const loadOf = (amount: number): PrescribedLoad =>
    mode === 'KG'
      ? { mode, amount, unit }
      : { mode, amount, unit, lift, increment, resolvedKg: null, referenceKg: null };

  const commit = (next: SetTarget[]) => onChange(withRows(exercise, next));
  const setKind = (i: number, kind: SetTarget['kind']) => {
    const row = rows[i];
    const top = rows.find((other, j) => j !== i && other.kind === 'TOP')?.load;
    let load = row.load;
    // A back-off hangs from the top set (−10 % to start); no other kind keeps that link.
    if (kind === 'BACKOFF' && top)
      load = { mode: 'PERCENT_TOP', amount: 90, unit: top.unit, increment: top.increment };
    else if (row.load?.mode === 'PERCENT_TOP') load = null;
    commit(rows.map((other, j) => (j === i ? { ...other, kind, load } : other)));
  };
  /** Later sets that still matched this one follow the edit, so equal sets are typed once. */
  const edit = (i: number, patch: Partial<SetTarget>, fill = true, from = rows) => {
    const keys = Object.keys(patch) as (keyof SetTarget)[];
    const before = from[i];
    commit(
      from.map((row, j) =>
        j === i ||
        (fill &&
          j > i &&
          row.kind === before.kind &&
          keys.every((key) => same(row[key], before[key])))
          ? { ...row, ...patch }
          : row,
      ),
    );
  };
  // Typing 12 over 10 goes through 1: each key counts from what the cell held on entering it, so a
  // set that happened to have that 1 does not follow.
  const entered = useRef(exercise);
  const cellBasics = {
    onProblem: setProblem,
    told: problem !== null,
    onEnter: () => {
      entered.current = exercise;
    },
    onRestore: () => onChange(entered.current),
  };
  const focus = (row: number, column: number) =>
    requestAnimationFrame(() =>
      card.current?.querySelector<HTMLInputElement>(`[data-cell="${row}:${column}"]`)?.focus(),
    );
  const addAfter = (i: number, column = 0) => {
    if (rows.length >= MAX_SETS) return;
    const base = rows[i];
    // After a top set the next one is its back-off (top set −10 %); after that, more of the same.
    const next: SetTarget =
      base.kind === 'TOP'
        ? {
            ...base,
            kind: 'BACKOFF',
            notes: null,
            load: base.load
              ? {
                  mode: 'PERCENT_TOP',
                  amount: 90,
                  unit: base.load.unit,
                  increment: base.load.increment,
                }
              : null,
          }
        : { ...base, notes: null };
    commit([...rows.slice(0, i + 1), next, ...rows.slice(i + 1)]);
    focus(i + 1, column);
  };
  const keys = (i: number, column: number) => (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      // Enter walks down the column like a spreadsheet; only the last row grows the exercise.
      event.preventDefault();
      if (i < rows.length - 1) focus(i + 1, column);
      else addAfter(i, column);
    } else if (
      event.key === 'Tab' &&
      !event.shiftKey &&
      column === (fromTop(rows[i]) ? (effort === 'NONE' ? 0 : 1) : 2)
    ) {
      // Tab goes on to the next set: the button beside the load removes the set, a bad place to land.
      event.preventDefault();
      if (i < rows.length - 1)
        card.current?.querySelector<HTMLInputElement>(`[data-cell="${i + 1}:0"]`)?.focus();
      else card.current?.querySelector<HTMLButtonElement>('.set-add')?.focus();
    } else if (event.key === 'ArrowDown' && i < rows.length - 1) {
      event.preventDefault();
      focus(i + 1, column);
    } else if (event.key === 'ArrowUp' && i > 0) {
      event.preventDefault();
      focus(i - 1, column);
    }
  };
  const setLoadMode = (value: string) => {
    const next =
      value === 'KG'
        ? { mode: 'KG' as const }
        : { mode: 'PERCENT_TM' as const, lift: value as Lift, increment };
    setPending(next);
    if (!shape) return;
    // Kilos and percentages are different numbers: 62,5 kg must not turn into 62,5 %. With the TM
    // one becomes the other (87 % ↔ 157,5 kg); without it there is nothing to convert with.
    const convert = (load: PrescribedLoad): PrescribedLoad | null => {
      const base = { ...load, resolvedKg: null, referenceKg: null };
      if (next.mode !== 'KG' && load.mode !== 'KG') return { ...base, ...next };
      if (next.mode === 'KG') {
        const max = prefs.maxOf(load.lift ?? '');
        const step = load.increment ?? increment;
        if (!max) return null;
        return {
          ...base,
          mode: 'KG',
          lift: null,
          amount: Math.round((max * load.amount) / 100 / step) * step,
        };
      }
      const max = prefs.maxOf(next.lift);
      if (!max) return null;
      return { ...base, ...next, amount: Math.round((load.amount / max) * 200) / 2 };
    };
    commit(
      rows.map((row) => (row.load && !fromTop(row) ? { ...row, load: convert(row.load) } : row)),
    );
  };

  const kilos =
    unit === 'EACH' ? 'kg/manc.' : prefs.pairedLoad(exercise.exerciseId) ? 'kg total' : 'kg';
  const loadHeader = cardio ? 'km' : mode === 'KG' ? kilos : `% ${LIFTS[lift]}`;
  const extras = [
    exercise.restSeconds != null && `Descanso ${restLabel(exercise.restSeconds)}`,
    exercise.supersetGroup != null && `Superserie ${exercise.supersetGroup}`,
  ].filter(Boolean);
  // Folded, the card reads as one line of figures: series, reps, effort and load, each named once.
  const spread = (values: (number | null | undefined)[]) => {
    const set = [...new Set(values.filter((v): v is number => v != null))];
    if (!set.length) return null;
    const lo = Math.min(...set);
    const hi = Math.max(...set);
    return lo === hi ? comma(lo) : `${comma(lo)}–${comma(hi)}`;
  };
  const reps = [...new Set(rows.map((row) => repsText(row).replace('-', '–')).filter(Boolean))];
  type Part = { lead?: string; value: string | null; unit: string };
  const parts: (Part | false | 0)[] = [
    { value: String(rows.length), unit: rows.length === 1 ? 'serie' : 'series' },
    reps.length && {
      value:
        reps.length === 1
          ? reps[0]
          : rows.map((row) => repsText(row).replace('-', '–') || '–').join(' · '),
      unit: unitOfDose || 'reps',
    },
    effort !== 'NONE' && {
      lead: effort,
      value: spread(rows.map((row) => (effort === 'RPE' ? row.rpe : row.rir))),
      unit: '',
    },
    {
      value: cardio
        ? comma(km) || null
        : spread(rows.map((row) => (fromTop(row) ? null : row.load?.amount))),
      unit: loadHeader,
    },
  ];
  // Every card keeps the four slots so the figures line up in columns down the day.
  const slots = parts.map((part) =>
    part && part.value ? (part as Part & { value: string }) : null,
  );
  const summary = slots.filter((part): part is Part & { value: string } => !!part);
  // A top set with its back-offs is not «3 series at 87 %»: folded, it reads as the week's cards do,
  // each part with its kilos («1 × 3 top 157,5 + 2 × 3 back-off 142,5 kg · RPE 8»).
  const mixedKinds = rows.length > 1 && rows.some((row) => row.kind !== rows[0].kind);
  const line = mixedKinds
    ? gridText(
        withKilos(exercise, {
          squat: prefs.maxOf('squat'),
          bench: prefs.maxOf('bench'),
          deadlift: prefs.maxOf('deadlift'),
        }),
      )
    : null;
  const columns = `${effort === 'NONE' ? 'set-grid set-grid-2' : 'set-grid'}${versus ? ' set-grid-versus' : ''}`;
  const sides = effort === 'NONE' ? 2 : 3;
  const variant = [exercise.variantMachine, exercise.variantGrip].filter(Boolean).join(' · ');

  return (
    <li
      data-tour="exercise-prescription"
      ref={(node) => {
        card.current = node;
        drag.innerRef(node);
      }}
      {...drag.draggableProps}
      className="set-card"
      data-compact={compact ? '' : undefined}
      data-open={compact && open ? '' : undefined}
      style={drag.draggableProps.style}
      // Escape closes what was opened last: these options before the day they are in.
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.defaultPrevented || (!options && openSet == null)) return;
        e.preventDefault();
        e.stopPropagation();
        if (openSet != null) setOpenSet(null);
        else setOptions(false);
      }}
    >
      {/* The chevron is the keyboard path; a click anywhere else on the head that is not a control does the same. */}
      <div
        className="set-card-head"
        onClick={(e) => {
          if (!compact) return;
          if (
            (e.target as HTMLElement).closest(
              'button, input, select, a, .variant-chip, [data-rbd-drag-handle-draggable-id]',
            )
          )
            return;
          setOpen(!open);
        }}
      >
        <span {...drag.dragHandleProps} aria-label={`Arrastrar ${name}`} className="set-card-grip">
          <GripVertical size={16} aria-hidden />
        </span>
        <span className="set-card-media" aria-hidden="true">
          <ExerciseStill src={gif} size={16} />
        </span>
        <span className="set-card-name" title={name}>
          <span className="set-card-index">{index + 1}.</span> {name}
          {variant && folded && <span className="set-card-variant">{variant}</span>}
          {vetoed && (
            <span className="set-card-vetoed" role="status">
              <TriangleAlert size={13} aria-hidden /> Vetado para este {who.one}
              {vetoed.reason ? `: ${vetoed.reason}` : ''}
            </span>
          )}
        </span>
        <input
          className="set-exercise-note"
          hidden={folded}
          aria-label={`Nota de ${name}`}
          placeholder={`Nota para el ${who.one} (técnica, tempo, sensaciones)`}
          maxLength={500}
          value={exercise.notes ?? ''}
          onChange={(e) => onChange({ ...exercise, notes: e.target.value || null })}
        />
        {detail && !folded && !askVariant && (
          <button type="button" className="set-card-variant-add" onClick={() => setVariants(true)}>
            Agarre o variante
          </button>
        )}
        {detail && !folded && askVariant && (
          <span className="set-card-variants">
            <VariantChip
              label="Agarre"
              what={`Agarre de ${name}`}
              value={exercise.variantGrip}
              options={GRIPS}
              last={last?.variant?.grip}
              onChange={(variantGrip) => onChange({ ...exercise, variantGrip })}
            />
            <VariantChip
              label="Máquina o variante"
              what={`Máquina o variante de ${name}`}
              value={exercise.variantMachine}
              options={MACHINES}
              last={last?.variant?.machine}
              onChange={(variantMachine) => onChange({ ...exercise, variantMachine })}
            />
          </span>
        )}
        {folded && (
          <button
            type="button"
            className="set-sum"
            aria-label={`Abrir ${name}: ${line ?? summary.map((part) => [part.lead, part.value, part.unit].filter(Boolean).join(' ')).join(', ')}`}
            onClick={() => setOpen(true)}
          >
            {line ? (
              <span className="set-sum-line">{line}</span>
            ) : (
              slots.map((part, i) =>
                part ? (
                  <span key={i} className="set-sum-part" data-slot={i}>
                    {part.lead && <small>{part.lead}</small>}
                    <strong>{part.value}</strong>
                    <small>{part.unit}</small>
                  </span>
                ) : (
                  <span key={i} className="set-sum-part" data-slot={i} data-empty="" />
                ),
              )
            )}
          </button>
        )}
        {compact && (
          <button
            type="button"
            className="set-icon"
            aria-label={`${open ? 'Plegar' : 'Serie a serie y opciones de'} ${name}`}
            aria-expanded={open}
            title={open ? 'Plegar' : 'Serie a serie, descanso, nota y más'}
            data-flip={open ? '' : undefined}
            onClick={() => setOpen(!open)}
          >
            <ChevronDown size={16} aria-hidden />
          </button>
        )}
        {!folded && (
          <button
            type="button"
            className="set-icon"
            aria-label={`Más opciones de ${name}`}
            aria-expanded={options}
            aria-controls={optionsId}
            title="Descanso, superserie, tipo de carga y cambiar ejercicio"
            onClick={() => setOptions((shown) => !shown)}
          >
            <MoreHorizontal size={16} aria-hidden />
          </button>
        )}
        <button
          type="button"
          className="set-icon"
          aria-label={`Quitar ${name}`}
          title="Quitar ejercicio"
          onClick={onRemove}
        >
          <X size={16} aria-hidden />
        </button>
      </div>

      {options && !folded && (
        <div id={optionsId} className="set-options" role="group" aria-label={`Opciones de ${name}`}>
          <label>
            Descanso
            <Cell
              {...cellBasics}
              className="form-input"
              label={`Descanso de ${name}`}
              placeholder="90 o 2:00"
              hint={HINTS.rest}
              text={exercise.restSeconds == null ? '' : restLabel(exercise.restSeconds)}
              parse={parseRest}
              onCommit={(restSeconds) => onChange({ ...exercise, restSeconds })}
              onKeyDown={() => {}}
            />
          </label>
          {day.length > 1 && (
            <label>
              Superserie con
              <Select
                className="form-input"
                value={partner < 0 ? '' : String(partner)}
                onChange={(e) => onSuperset(e.target.value === '' ? null : Number(e.target.value))}
              >
                <option value="">Ninguno</option>
                {day.map((other, j) =>
                  j === index ? null : (
                    <option key={j} value={j}>
                      {j + 1}. {other.exerciseName || other.exerciseId}
                    </option>
                  ),
                )}
              </Select>
            </label>
          )}
          {prefs.effort !== 'NONE' && (
            <label>
              El esfuerzo se pauta en
              <Select
                className="form-input"
                value={effort}
                onChange={(e) => setEffort(e.target.value as 'RPE' | 'RIR')}
              >
                <option value="RPE">RPE (1 a 10)</option>
                <option value="RIR">RIR (en reserva)</option>
              </Select>
            </label>
          )}
          {!cardio && (strength || mode !== 'KG') && (
            <label>
              La carga se pauta en
              <Select
                className="form-input"
                value={mode === 'KG' ? 'KG' : lift}
                onChange={(e) => setLoadMode(e.target.value)}
              >
                <option value="KG">Kilos</option>
                <option value="squat">% del TM de sentadilla</option>
                <option value="bench">% del TM de banca</option>
                <option value="deadlift">% del TM de peso muerto</option>
              </Select>
            </label>
          )}
          {mode !== 'KG' && (
            <label>
              Redondeo de kilos
              <Select
                className="form-input"
                value={String(increment)}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setPending({ mode, lift, increment: next });
                  commit(
                    rows.map((row) =>
                      row.load && row.load.mode !== 'KG'
                        ? { ...row, load: { ...row.load, increment: next } }
                        : row,
                    ),
                  );
                }}
              >
                <option value="2.5">De 2,5 en 2,5 kg</option>
                <option value="1">De 1 en 1 kg</option>
                <option value="0.5">De 0,5 en 0,5 kg</option>
              </Select>
            </label>
          )}
          {mode === 'KG' && !shape && !cardio && (
            <label>
              Carga en texto
              <input
                className="form-input"
                maxLength={60}
                placeholder="p. ej. goma roja"
                value={exercise.loadHint ?? ''}
                onChange={(e) => onChange({ ...exercise, loadHint: e.target.value || null })}
              />
            </label>
          )}
          <SwapExercise exercise={exercise} onChange={onChange} onSwapped={onSwapped} />
          {send && (
            <div className="set-send">
              <label>
                Enviar a otro día
                <Select
                  className="form-input"
                  aria-label={`Día al que enviar ${name}`}
                  value={sendTo}
                  onChange={(e) => setSendTo(Number(e.target.value))}
                >
                  {send.days.map((day) => (
                    <option key={day.value} value={day.value}>
                      {day.label}
                    </option>
                  ))}
                </Select>
              </label>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => send.onSend(sendTo, false)}
              >
                Copiar
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => send.onSend(sendTo, true)}
              >
                Mover
              </button>
            </div>
          )}
        </div>
      )}

      {folded && (exercise.notes || exercise.supersetGroup != null) && (
        <p className="set-fold-note">
          {[exercise.notes, extras.find((extra) => String(extra).startsWith('Superserie'))]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
      <div role="group" aria-label={`Series de ${name}`} className="set-rows" hidden={folded}>
        {/* The line is there before the athlete's history arrives, so the cards below do not drop
            when «Hizo el…» joins it. */}
        {detail && (
          <div className={`${columns} set-grid-sides`} aria-hidden>
            <span />
            <span style={{ gridColumn: `span ${sides}` }}>Pauta</span>
            {versus && (
              <span className="set-past-side" style={{ gridColumn: `span ${sides}` }}>
                Hizo el {format(last.date, 'd MMM', { locale: es })}
              </span>
            )}
            <span />
          </div>
        )}
        <div className={`${columns} set-grid-head`} aria-hidden>
          <span />
          <span>{REPS[unitOfDose]}</span>
          {effort !== 'NONE' && <span>{effort}</span>}
          <span>{loadHeader}</span>
          {versus && (
            <>
              <span className="set-past-side">{REPS[unitOfDose]}</span>
              {effort !== 'NONE' && <span>{effort}</span>}
              <span>{cardio ? 'km' : 'kg'}</span>
            </>
          )}
          <span />
        </div>
        {rows.map((row, i) => {
          const kind = KINDS.find((item) => item.value === row.kind) ?? KINDS[0];
          return (
            <div key={i} className="contents">
              <div className={columns}>
                <button
                  type="button"
                  className="set-number"
                  aria-label={`Serie ${i + 1}, ${kind.label.toLowerCase()}: pulsa para cambiar el tipo`}
                  aria-expanded={openSet === i}
                  title="Tipo y nota de la serie"
                  data-kind={row.kind}
                  data-note={row.notes ? '' : undefined}
                  onClick={() => setOpenSet(openSet === i ? null : i)}
                >
                  {kind.tag || i + 1}
                </button>
                <Cell
                  {...cellBasics}
                  cell={`${i}:0`}
                  label={`${unitOfDose === 's' ? 'Segundos' : cardio ? 'Minutos' : 'Repeticiones'} de la serie ${i + 1}`}
                  text={repsText(row)}
                  hint={HINTS[unitOfDose || 'reps']}
                  parse={(text) => parseReps(text, unitOfDose)}
                  onCommit={(value) => edit(i, value, true, rowsOf(entered.current))}
                  onKeyDown={keys(i, 0)}
                />
                {effort !== 'NONE' && (
                  <Cell
                    {...cellBasics}
                    cell={`${i}:1`}
                    numeric
                    label={`${effort} de la serie ${i + 1}`}
                    hint={HINTS[effort]}
                    text={comma((effort === 'RPE' ? row.rpe : row.rir) ?? '')}
                    parse={parseEffort}
                    onCommit={(value) => {
                      const patch = value ?? (effort === 'RPE' ? { rpe: null } : { rir: null });
                      const scale =
                        'rpe' in patch && patch.rpe != null
                          ? 'RPE'
                          : 'rir' in patch && patch.rir != null
                            ? 'RIR'
                            : effort;
                      if (scale !== effort) {
                        // The whole exercise moves to the scale typed, the other sets converted.
                        setPendingEffort(scale);
                        commit(
                          convert(rowsOf(entered.current), scale).map((row, j) =>
                            j === i ? { ...row, ...patch } : row,
                          ),
                        );
                      } else edit(i, patch, true, rowsOf(entered.current));
                    }}
                    onKeyDown={keys(i, 1)}
                  />
                )}
                {cardio ? (
                  <Cell
                    {...cellBasics}
                    cell={`${i}:2`}
                    numeric
                    label={`Kilómetros de la serie ${i + 1}`}
                    hint={HINTS.km}
                    text={comma(km)}
                    parse={(text) => numberIn(0, 500, 0.01)(text.replace(/\s*km$/i, ''))}
                    // One distance for every set: «6 × 0,4 km».
                    onCommit={(value) =>
                      onChange({ ...exercise, loadHint: value ? `${comma(value)} km` : null })
                    }
                    onKeyDown={keys(i, 2)}
                  />
                ) : fromTop(row) ? (
                  <span
                    className="set-from-top"
                    title="Se calcula con el top set que haga ese día"
                    aria-label={`Carga de la serie ${i + 1}: ${topShareText(row.load!.amount)}`}
                  >
                    −{comma(100 - row.load!.amount)} %
                  </span>
                ) : (
                  <Cell
                    {...cellBasics}
                    cell={`${i}:2`}
                    numeric
                    label={`Carga de la serie ${i + 1} (${loadHeader})`}
                    hint={HINTS[mode]}
                    text={comma(row.load?.amount ?? '')}
                    parse={numberIn(0, mode === 'KG' ? 2000 : 200, 0.25)}
                    onCommit={(value) =>
                      edit(
                        i,
                        { load: value == null ? null : loadOf(value) },
                        true,
                        rowsOf(entered.current),
                      )
                    }
                    onKeyDown={keys(i, 2)}
                  />
                )}
                {versus && <PastSet set={last.sets[i]} effort={effort} index={i} cardio={cardio} />}
                <button
                  type="button"
                  className="set-icon"
                  aria-label={`Quitar la serie ${i + 1}`}
                  title="Quitar serie"
                  disabled={rows.length === 1}
                  onClick={() => {
                    setOpenSet(null);
                    commit(rows.filter((_, j) => j !== i));
                  }}
                >
                  <X size={14} aria-hidden />
                </button>
              </div>
              {openSet === i ? (
                <div className="set-detail">
                  <Select
                    className="form-input"
                    aria-label={`Tipo de la serie ${i + 1}`}
                    value={row.kind}
                    onChange={(e) => setKind(i, e.target.value as SetTarget['kind'])}
                  >
                    {KINDS.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </Select>
                  {row.kind === 'BACKOFF' && rows.some((other) => other.kind === 'TOP') && (
                    <Select
                      className="form-input"
                      aria-label={`Carga del back-off ${i + 1}`}
                      value={fromTop(row) ? String(row.load!.amount) : ''}
                      onChange={(e) =>
                        edit(
                          i,
                          {
                            load: e.target.value
                              ? {
                                  mode: 'PERCENT_TOP',
                                  amount: Number(e.target.value),
                                  unit,
                                  increment,
                                }
                              : null,
                          },
                          false,
                        )
                      }
                    >
                      <option value="">Carga que escribo</option>
                      {[97.5, 95, 92.5, 90, 87.5, 85, 82.5, 80, 75, 70].map((percent) => (
                        <option key={percent} value={percent}>
                          Top set −{comma(100 - percent)} %
                        </option>
                      ))}
                    </Select>
                  )}
                  <input
                    className="form-input"
                    aria-label={`Nota de la serie ${i + 1}`}
                    placeholder="Nota de esta serie"
                    maxLength={500}
                    value={row.notes ?? ''}
                    onChange={(e) => edit(i, { notes: e.target.value || null }, false)}
                  />
                </div>
              ) : (
                row.notes && <p className="set-note">{row.notes}</p>
              )}
            </div>
          );
        })}
        {mode !== 'KG' && <Kilos rows={rows} lift={lift} increment={increment} />}
      </div>
      {detail && use && (
        <Trend sessions={use.recent} hidden={folded} effort={effort} unit={unitOfDose} />
      )}
      {problem ? (
        <p className="set-problem" role="status">
          {problem}
        </p>
      ) : (
        odd(rows, !!unitOfDose) && (
          <p className="set-problem" role="status">
            {odd(rows, !!unitOfDose)}
          </p>
        )
      )}
      <button
        type="button"
        className="set-add"
        hidden={folded}
        disabled={rows.length >= MAX_SETS}
        onClick={() => addAfter(rows.length - 1)}
      >
        <Plus size={14} aria-hidden /> Serie
      </button>
    </li>
  );
}
