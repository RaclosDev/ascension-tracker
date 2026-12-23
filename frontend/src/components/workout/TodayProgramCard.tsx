import { completedSets, formatSessionLength } from '@/lib/workout/format';
import { doseUnit } from '@/lib/workout/hold';
import type { CompletedWorkout } from '@/lib/workout/types';
import { useWorkoutHistory } from '@/lib/workout/api';
import { programTitle } from '../../lib/coach/programTitle';
import { confirmAction } from '../../lib/confirmation';
import toast from 'react-hot-toast';
import { Fragment, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useBackCloses } from '@/hooks/use-back-closes';
import '@/styles/workout-sheets.css';
import { Check, ChevronRight, Play, X } from 'lucide-react';
import { apiErrorMessage, formatCoachDate } from '@/lib/coach/api';
import { WEEKDAY_LABELS } from '@/lib/coach/weekdays';
import { toPrescribedDay, useLeaveProgram, useTodayPlans, type TodayPlan } from '@/lib/coach/today';
import { useWorkoutStore } from '@/lib/workout/store';
import { rowsOf } from '@/lib/coach/prescription';
import { formatNumber } from '@/utils/formatNumber';
import type { ProgramExercise } from '@/lib/coach/coachPrograms';
import { useExerciseMap } from '@/lib/workout/use-exercise-map';
import { ExerciseThumb, ExerciseThumbs } from './ExerciseThumbs';

const SHOWN = 4;

/** The kilos of each working set: a back-off is its share of the top set, rounded like the session. */
function workingSets(exercise: ProgramExercise) {
  const rows = rowsOf(exercise).filter((row) => row.kind !== 'WARMUP');
  const kilos = (row: (typeof rows)[number]): number | null => {
    const load = row.load;
    if (!load) return null;
    if (load.mode === 'KG') return load.amount;
    if (load.mode === 'PERCENT_TOP') {
      const top = rows.find((other) => other.kind === 'TOP');
      const topKg = top ? kilos(top) : null;
      const step = load.increment ?? 2.5;
      return topKg == null ? null : Math.round((topKg * load.amount) / 100 / step) * step;
    }
    return load.resolvedKg ?? null;
  };
  return rows.map((row) => ({ ...row, kg: kilos(row) }));
}

const n = (value: number) => formatNumber(value, 2);

/**
 * An exercise as a lifter writes it, in two short lines: the work, then what changes in it.
 *   «Top 97,5 kg × 3 @8» · «+ 3 series de 5 con 85 kg · pausa 1 s»
 *   «4 series de 4 · 100 kg @7–7,5» · «La última sube a 105 kg @8»
 *   «3 series de 8–10 · hasta 77,5 kg · RIR 1–2» · «Y una última de 12–15 con 60 kg · RIR 1»
 *   «3 series de 10–12 @8–9» · «Carga a tu elección»
 * RPE goes as «@8», the lifter's notation; RIR as itself.
 */
function dose(exercise: ProgramExercise): { main: string; extra: string } {
  const unit = doseUnit(exercise);
  const text = plainDose(exercise);
  if (!unit) return text;
  const timed = (line: string) => line.replace(/ de ([\d–]+)/g, ` de $1 ${unit}`);
  return {
    main: timed(text.main),
    extra: text.extra === FREE ? (exercise.loadHint ?? '') : timed(text.extra),
  };
}

const FREE = 'Carga a tu elección';
function plainDose(exercise: ProgramExercise): { main: string; extra: string } {
  const sets = workingSets(exercise);
  type Set = (typeof sets)[number];
  const repsOf = (set: Set) =>
    set.reps == null
      ? ''
      : `${set.reps}${set.repsMax && set.repsMax > set.reps ? `–${set.repsMax}` : ''}`;
  const span = (values: number[], digits = 1) =>
    Math.min(...values) === Math.max(...values)
      ? formatNumber(values[0], digits)
      : `${formatNumber(Math.min(...values), digits)}–${formatNumber(Math.max(...values), digits)}`;
  const series = (count: number, reps: string) =>
    `${count} ${count === 1 ? 'serie' : 'series'}${reps ? ` de ${reps}` : ''}`;
  const effort = (group: Set[]) => {
    const rpe = group.flatMap((set) => (set.rpe == null ? [] : [set.rpe]));
    const rir = group.flatMap((set) => (set.rir == null ? [] : [set.rir]));
    return rpe.length ? ` @${span(rpe)}` : rir.length ? ` · RIR ${span(rir)}` : '';
  };
  const loadsOf = (group: Set[]) => group.flatMap((set) => (set.kg == null ? [] : [set.kg]));
  // A pause the coach wrote in the notes changes the weight a lifter moves: it shows here too.
  const pause = exercise.notes?.match(/pausa de (\d+(?:[,.]\d+)?) ?s/i);
  // It goes with the work, not the back-offs: the coach asks for it on every set.
  const result = (main: string, extra = '') => ({
    main: pause ? `${main} · pausa ${pause[1]} s` : main,
    extra,
  });

  // A top set and its back-offs: the heavy one leads with its kilos and effort.
  const top = sets.find((set) => set.kind === 'TOP');
  const back = sets.filter((set) => set.kind === 'BACKOFF');
  if (top && back.length) {
    const backLoads = loadsOf(back);
    return result(
      `Top ${top.kg != null ? `${n(top.kg)} kg × ` : '× '}${repsOf(top)}${top.rpe != null ? ` @${formatNumber(top.rpe, 1)}` : ''}`,
      `+ ${series(back.length, repsOf(back[0]))}${backLoads.length ? ` con ${span(backLoads, 2)} kg` : ''}`,
    );
  }

  // The last set apart: heavier or lighter on the same reps, or a different set to finish.
  if (sets.length >= 3) {
    const others = sets.slice(0, -1);
    const last = sets[sets.length - 1];
    const otherReps = spanReps(others);
    const otherLoads = loadsOf(others);
    const sameReps = new Set(others.map(repsOf)).size === 1 && repsOf(last) === repsOf(others[0]);
    const evenLoad = otherLoads.length === others.length && new Set(otherLoads).size === 1;
    if (sameReps && evenLoad && last.kg != null && last.kg !== otherLoads[0])
      return result(
        `${series(sets.length, otherReps)} · ${n(otherLoads[0])} kg${effort(others)}`,
        `La última ${last.kg > otherLoads[0] ? 'sube' : 'baja'} a ${n(last.kg)} kg${effort([last])}`,
      );
    const lastLow = last.reps ?? 0;
    const [low, high] = otherReps.split('–').map(Number);
    const outside =
      last.reps != null && (lastLow > (high || low) || (last.repsMax ?? lastLow) < low);
    if (outside && otherReps)
      return result(
        `${series(others.length, otherReps)}${loadLine(otherLoads)}${effort(others)}`,
        `Y una última de ${repsOf(last)}${last.kg != null ? ` con ${n(last.kg)} kg` : ''}${effort([last])}`,
      );
  }

  const loads = loadsOf(sets);
  const reps = new Set(sets.map(repsOf)).size === 1 ? repsOf(sets[0]) : spanReps(sets);
  if (!loads.length)
    return result(`${series(sets.length, reps)}${effort(sets)}`, exercise.loadHint || FREE);
  return result(`${series(sets.length, reps)}${loadLine(loads)}${effort(sets)}`);
}

/** « · 85 kg» when every set weighs the same, « · hasta 77,5 kg» when they climb. */
function loadLine(loads: number[]) {
  if (!loads.length) return '';
  return new Set(loads).size === 1
    ? ` · ${n(loads[0])} kg`
    : ` · hasta ${n(Math.max(...loads))} kg`;
}

/**
 * A line breaks only between its pieces: «RIR 1–2» never lands alone on a narrow phone, and the
 * «·» travels with the piece that follows it.
 */
function Pieces({ text }: { text: string }) {
  return (
    <>
      {text.split(' · ').map((piece, i) => (
        <Fragment key={i}>
          {i > 0 && ' '}
          <span className="whitespace-nowrap">
            {i > 0 && '· '}
            {piece}
          </span>
        </Fragment>
      ))}
    </>
  );
}

/** «8–15» from sets of 10, 8–10 and 12–15. */
function spanReps(sets: { reps: number | null; repsMax?: number | null }[]) {
  const low = Math.min(...sets.flatMap((set) => (set.reps == null ? [] : [set.reps])));
  const high = Math.max(
    ...sets.flatMap((set) => (set.reps == null ? [] : [set.repsMax ?? set.reps])),
  );
  return Number.isFinite(low) ? (low === high ? String(low) : `${low}–${high}`) : '';
}

/** «5 ejercicios · 17 series · unos 80 min»: the size of the day before opening it. */
function dayStats(exercises: ProgramExercise[]) {
  let sets = 0;
  let seconds = 0;
  for (const exercise of exercises) {
    const rows = rowsOf(exercise);
    sets += rows.filter((row) => row.kind !== 'WARMUP').length;
    // About 40 s under the bar per set, plus the rest the coach set (90 s when none).
    const unit = doseUnit(exercise);
    const each = (reps: number | null) => (unit && reps ? reps * (unit === 'min' ? 60 : 1) : 40);
    const rest = exercise.restSeconds ?? (unit === 'min' ? 0 : 90);
    for (const row of rows) seconds += each(row.reps) + rest;
  }
  const minutes = Math.max(5, Math.round(seconds / 300) * 5);
  return [
    `${exercises.length} ${exercises.length === 1 ? 'ejercicio' : 'ejercicios'}`,
    `${sets} ${sets === 1 ? 'serie' : 'series'}`,
    `${minutes} min`,
  ].join(' · ');
}

/** The same line for a day already trained, with what was really done. */
function doneStats(workout: CompletedWorkout) {
  const done = workout.exercises.filter((ex) => ex.sets.some((set) => set.completed));
  const sets = completedSets(done);
  return [
    `${done.length} ${done.length === 1 ? 'ejercicio' : 'ejercicios'}`,
    `${sets} ${sets === 1 ? 'serie' : 'series'}`,
    formatSessionLength(workout.finishedAt - workout.startedAt),
  ].join(' · ');
}

const PHASE_ORDER = { ACTIVE: 0, UPCOMING: 1, FINISHED: 2 };

export function TodayProgramCard({
  exerciseName,
  showStart = true,
}: {
  exerciseName: (id: string) => string;
  /** Off when the screen already has the start button elsewhere (the week's summary above). */
  showStart?: boolean;
}) {
  const plans = useTodayPlans();
  if (!plans.data?.length) return null;
  // Nearest first; of the weeks still to come only the next one gets a card, the rest a count.
  const sorted = [...plans.data].sort(
    (a, b) => PHASE_ORDER[a.phase] - PHASE_ORDER[b.phase] || a.startDate.localeCompare(b.startDate),
  );
  const upcoming = sorted.filter((plan) => plan.phase === 'UPCOMING');
  const later = upcoming.length - 1;
  // With a week running, the next one waits its turn: it gets its card only when nothing is on.
  const lead = sorted.find((plan) => plan.phase === 'ACTIVE');
  return (
    <section aria-label="Hoy" className="flex flex-col gap-3" style={{ marginBottom: '1.5rem' }}>
      {sorted
        .filter((plan) => plan.phase !== 'UPCOMING' || (!lead && plan === upcoming[0]))
        .map((plan) => (
          <PlanCard
            key={plan.assignmentId}
            plan={plan}
            running={!!lead}
            more={plan === upcoming[0] ? later : 0}
            showStart={showStart}
            exerciseName={exerciseName}
          />
        ))}
    </section>
  );
}

function PlanCard({
  plan,
  running,
  more,
  showStart,
  exerciseName,
}: {
  plan: TodayPlan;
  /** Another week is in progress, so an upcoming one follows it. */
  running: boolean;
  /** Weeks prepared after this one: said at the foot of the card, not loose under it. */
  more: number;
  showStart: boolean;
  exerciseName: (id: string) => string;
}) {
  const startFromProgramDay = useWorkoutStore((s) => s.startFromProgramDay);
  const [otherOpen, setOtherOpen] = useState(false);
  useBackCloses(otherOpen);
  useEffect(() => {
    if (!otherOpen) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOtherOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [otherOpen]);
  const [allShown, setAllShown] = useState(false);
  const leave = useLeaveProgram();
  const catalog = useExerciseMap();
  // A day whose exercises are all gone from the catalogue has nothing to train.
  const otherDays = plan.otherDays.filter((day) =>
    day.exercises.some((e) => e.exerciseName || catalog.has(e.exerciseId)),
  );
  const history = useWorkoutHistory();
  const done = (history.data?.pages[0]?.content as CompletedWorkout[] | undefined)?.find(
    (workout) => workout.id === plan.completedWorkoutId,
  );

  const leaveButton = (label: string, confirmText: string) => (
    <button
      type="button"
      className="btn btn-secondary"
      disabled={leave.isPending}
      onClick={async () => {
        if (
          !(await confirmAction({
            title: 'Quitar programa',
            description: confirmText,
            confirmLabel: 'Quitar programa',
            destructive: true,
          }))
        )
          return;
        leave.mutate(plan.assignmentId, {
          onError: (e) => toast.error(apiErrorMessage(e, 'No se pudo quitar el programa')),
        });
      }}
    >
      {label}
    </button>
  );

  return (
    <article className="card today-program flex flex-col gap-3">
      <header className="flex items-start justify-between gap-3">
        {/* The day leads, weekday and session in one title; the block and its coach follow in grey,
            in plain case, so the line stays short. «Hoy» would say the title twice. */}
        <div className="min-w-0 flex flex-col">
          {plan.phase === 'UPCOMING' && (
            <h2 className="text-lg font-bold text-white">
              {/* With a week already running this one is what follows it, not the start of it all. */}
              {running ? 'Empieza' : 'Tu programa empieza'} el{' '}
              {formatCoachDate(plan.startDate).replace(` ${new Date().getFullYear()}`, '')}
            </h2>
          )}
          {plan.phase === 'ACTIVE' && plan.day && (
            <>
              <p className="today-program-eyebrow">
                Hoy
                {plan.dayIndex != null && ` · ${WEEKDAY_LABELS[plan.dayIndex - 1].toLowerCase()}`}
              </p>
              <h2 className="today-program-title text-lg font-bold text-white truncate">
                {plan.day.name}
              </h2>
            </>
          )}
          {plan.phase === 'ACTIVE' && plan.day && (
            <p className="today-program-stats tabular-nums">
              {done ? doneStats(done) : dayStats(plan.day.exercises)}
            </p>
          )}
        </div>
        {plan.completedWorkoutId ? (
          <span className="hv-chip" data-tone="good">
            <Check size={14} strokeWidth={3} aria-hidden /> Hecho
          </span>
        ) : null}
        {!plan.completedWorkoutId &&
          plan.phase === 'ACTIVE' &&
          plan.week != null &&
          (plan.weeks ?? 1) > 1 && (
            <span className="text-sm whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>
              Semana {plan.week} de {plan.weeks}
            </span>
          )}
      </header>
      {plan.programNotes && <p className="text-sm whitespace-pre-wrap">{plan.programNotes}</p>}

      {plan.phase === 'UPCOMING' && more > 0 && (
        <p className="text-sm m-0" style={{ color: 'var(--text-secondary)' }}>
          {more === 1 ? 'Y 1 semana más preparada' : `Y ${more} semanas más preparadas`} por tu
          entrenador.
        </p>
      )}

      {plan.phase === 'FINISHED' && (
        <div className="flex items-center justify-between gap-3">
          <p className="m-0 font-semibold">Programa completado</p>
          {leaveButton(
            'Quitar',
            `¿Quitar «${programTitle(plan.programName)}» de Hoy? Seguirás teniéndolo guardado.`,
          )}
        </div>
      )}

      {plan.phase === 'ACTIVE' && !plan.day && (
        <p style={{ color: 'var(--text-secondary)' }}>Hoy es día de descanso.</p>
      )}

      {plan.phase === 'ACTIVE' && plan.day && (
        <>
          {plan.day.notes && <p className="today-program-note">{plan.day.notes}</p>}
          {plan.completedWorkoutId && (
            <ExerciseThumbs ids={plan.day.exercises.map((e) => e.exerciseId)} max={6} />
          )}
          {/* One line per exercise, its name and how many sets: the full dose is in the session. */}
          {!plan.completedWorkoutId && (
            <ol className="today-program-list flex flex-col gap-1">
              {plan.day.exercises.slice(0, allShown ? undefined : SHOWN).map((e, i) => (
                <li
                  key={i}
                  className="text-sm"
                  data-joined={
                    (e.supersetGroup != null &&
                      (allShown || i + 1 < SHOWN) &&
                      plan.day!.exercises[i + 1]?.supersetGroup === e.supersetGroup) ||
                    undefined
                  }
                >
                  <ExerciseThumb src={catalog.get(e.exerciseId)?.gifUrl} />
                  <span className="today-program-name">
                    {e.exerciseName ?? exerciseName(e.exerciseId)}
                  </span>
                  <span className="today-program-dose tabular-nums">
                    <Pieces text={dose(e).main} />
                  </span>
                  {dose(e).extra && (
                    <span className="today-program-extra tabular-nums">
                      <Pieces text={dose(e).extra} />
                    </span>
                  )}
                </li>
              ))}
            </ol>
          )}
          {!plan.completedWorkoutId && plan.day.exercises.length > SHOWN && (
            <button
              type="button"
              className="today-program-more"
              aria-expanded={allShown}
              onClick={() => setAllShown((v) => !v)}
            >
              {allShown ? 'Ver menos' : `Ver los ${plan.day.exercises.length}`}
            </button>
          )}
          {!plan.completedWorkoutId && showStart && (
            <button
              type="button"
              className="btn btn-primary today-program-start"
              aria-label="Empezar entreno pautado"
              onClick={() => startFromProgramDay(toPrescribedDay(plan.day!))}
            >
              <Play size={16} fill="currentColor" aria-hidden /> Empezar
            </button>
          )}
        </>
      )}

      {plan.phase === 'ACTIVE' && otherDays.length > 0 && (
        <button type="button" className="today-program-row" onClick={() => setOtherOpen(true)}>
          <span>Hacer otro día</span>
          <ChevronRight size={18} aria-hidden />
        </button>
      )}
      {otherOpen &&
        createPortal(
          <>
            <div
              className="workout-sheet-overlay"
              aria-hidden="true"
              onClick={() => setOtherOpen(false)}
            />
            <div
              className="workout-sheet ws"
              role="dialog"
              aria-modal="true"
              aria-labelledby={`other-${plan.assignmentId}`}
            >
              <div className="workout-sheet-handle" />
              <header className="workout-sheet-header ws-head">
                <div>
                  <h2 id={`other-${plan.assignmentId}`} className="workout-sheet-title">
                    Otro día
                  </h2>
                </div>
                <button
                  type="button"
                  className="workout-sheet-close"
                  onClick={() => setOtherOpen(false)}
                  aria-label="Cerrar"
                  autoFocus
                >
                  <X size={20} />
                </button>
              </header>
              <div className="workout-sheet-body">
                <ul className="ws-list">
                  {otherDays.map((day) => {
                    const weekday = WEEKDAY_LABELS[day.dayIndex - 1];
                    const label = `${day.name} (${weekday.toLowerCase()})`;
                    return (
                      <li key={day.id}>
                        <button
                          type="button"
                          className="ws-row"
                          aria-label={`Empezar ${label}`}
                          onClick={() => {
                            setOtherOpen(false);
                            startFromProgramDay(toPrescribedDay(day));
                          }}
                        >
                          <span className="ws-when">{weekday.slice(0, 3)}</span>
                          <span className="ws-main">
                            <span className="ws-name">{day.name}</span>
                            <ExerciseThumbs ids={day.exercises.map((e) => e.exerciseId)} max={4} />
                          </span>
                          <span className="ws-aside" />
                          <Play size={16} className="ws-go" aria-hidden />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          </>,
          document.body,
        )}
    </article>
  );
}
