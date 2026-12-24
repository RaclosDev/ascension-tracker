import { setDone, clockMinutes, clockText } from '@/lib/workout/format';
import { useState } from 'react';
import { subDays } from 'date-fns';
import { ChartLine, MessageSquareQuote } from 'lucide-react';
import type {
  CompletedWorkout,
  RecentWorkout,
  WorkoutExercise,
  WorkoutSet,
} from '@/lib/workout/types';
import type { ProgramExercise, SetTarget } from '@/lib/coach/coachPrograms';
import { doseUnit, type DoseUnit } from '@/lib/workout/hold';
import { repsText, rowsOf } from '@/lib/coach/prescription';
import { BASE_EXERCISES, useExerciseCatalog } from '@/lib/workout/exercises';
import { useClientData } from '@/lib/coach/api';
import { exerciseHistoryStats } from '@/utils/exerciseHistoryStats';
import { ExerciseTrend } from '../workout/ExerciseTrend';
import { TechniqueVideoLink } from '../workout/TechniqueVideo';
import { PrescriptionSummary } from './PrescriptionSummary';
import '../../styles/workout-review.css';
import { formatAmount } from '../../utils/formatNumber';
import { who } from '@/lib/coach/who';
import { ExerciseStill } from '@/components/workout/ExerciseStill';
import { isUnavailable } from '@/lib/workout/api';
import { QueryErrorNotice } from '@/components/QueryErrorNotice';

const TAGS: Partial<Record<WorkoutSet['type'], { tag: string; label: string }>> = {
  warmup: { tag: 'C', label: 'calentamiento' },
  drop: { tag: 'D', label: 'descendente' },
  failure: { tag: 'F', label: 'al fallo' },
};

const sameVariant = (p: ProgramExercise, e: WorkoutExercise) =>
  p.exerciseId === e.exerciseId &&
  (p.variantGrip ?? '') === (e.variant?.grip ?? '') &&
  (p.variantMachine ?? '') === (e.variant?.machine ?? '');

const num = (text?: string) => (text?.trim() ? Number(text.replace(',', '.')) : NaN);

/** The prescribed target of one set, in the editor's words: "8-10 · RPE 7 · 60 kg". */
function goalText(goal?: SetTarget, unit = '') {
  if (!goal) return '—';
  const load = goal.load
    ? goal.load.mode === 'KG'
      ? `${formatAmount(goal.load.amount)} kg`
      : goal.load.resolvedKg != null
        ? `${formatAmount(goal.load.resolvedKg)} kg`
        : `${formatAmount(goal.load.amount)} %`
    : '';
  const effort =
    goal.rpe != null
      ? `RPE ${formatAmount(goal.rpe)}`
      : goal.rir != null
        ? `RIR ${formatAmount(goal.rir)}`
        : '';
  return (
    [repsText(goal) && [repsText(goal), unit].filter(Boolean).join(' '), effort, load]
      .filter(Boolean)
      .join(' · ') || '—'
  );
}

const YEAR = subDays(new Date().setHours(0, 0, 0, 0), 365).getTime();

/** How the exercise has gone over the year: its best set of each session. */
function ExerciseCurve({
  linkId,
  exerciseId,
  unit,
}: {
  linkId: string;
  exerciseId: string;
  unit: DoseUnit;
}) {
  const history = useClientData<RecentWorkout[]>(linkId, `workouts/recent?since=${YEAR}`, true);
  const stats = exerciseHistoryStats(exerciseId, history.data ?? [], 'ALL', 'ALL', unit);
  const enough = (stats?.sessions.length ?? 0) >= 3;
  return (
    <div className="wr-curve">
      {!history.isError && isUnavailable(history) ? (
        <QueryErrorNotice retry={() => void history.refetch()} pending />
      ) : history.isPending ? (
        <p role="status">Cargando…</p>
      ) : history.isError ? (
        <p role="alert">No se pudo cargar.</p>
      ) : stats && enough ? (
        <ExerciseTrend sessions={stats.sessions} measure={stats.measure} held={unit === 's'} />
      ) : (
        <p>Menos de 3 sesiones este año</p>
      )}
    </div>
  );
}

/** A logged workout read like the editor's exercise cards: each set's target beside what was done. */
export function WorkoutReview({
  workout,
  exerciseName,
  prescribed = [],
  paged = false,
  linkId,
}: {
  workout: CompletedWorkout;
  exerciseName: (id: string) => string;
  prescribed?: ProgramExercise[];
  /** One exercise on screen at a time, picked from a strip: the review fits without scrolling. */
  paged?: boolean;
  /** Whose it is: with it, each exercise opens its curve. */
  linkId?: string;
}) {
  const [picked, setPicked] = useState(0);
  const [curve, setCurve] = useState<string | null>(null);
  const catalog = useExerciseCatalog().data;
  const gifs = new Map(
    [...BASE_EXERCISES, ...(Array.isArray(catalog) ? catalog : [])].map((e) => [e.id, e.gifUrl]),
  );
  const sets = workout.exercises.flatMap((exercise) => exercise.sets);
  const done = sets.filter(setDone);
  const effort = done.filter((set) => set.rpe?.trim() || set.rir?.trim());
  const skipped = prescribed.filter((p) => !workout.exercises.some((e) => sameVariant(p, e)));
  const shown = Math.min(picked, workout.exercises.length + skipped.length - 1);
  const nameOf = (exercise: CompletedWorkout['exercises'][number]) => {
    const matches = prescribed.filter((p) => sameVariant(p, exercise));
    return (
      (matches.length === 1 ? matches[0].exerciseName : null) ?? exerciseName(exercise.exerciseId)
    );
  };
  return (
    <div className="wr">
      <dl className="wr-stats">
        {done.length < sets.length && (
          <div data-short="">
            <dt>Series hechas</dt>
            <dd>
              {done.length}/{sets.length}
            </dd>
          </div>
        )}
        {effort.length < done.length && (
          <div>
            <dt>Con esfuerzo anotado</dt>
            <dd>
              {effort.length}/{done.length}
            </dd>
          </div>
        )}
        {skipped.length > 0 && (
          <div data-short="">
            <dt>Ejercicios sin hacer</dt>
            <dd>{skipped.length}</dd>
          </div>
        )}
      </dl>
      {workout.notes && (
        <blockquote className="wr-quote">
          <MessageSquareQuote size={16} aria-hidden />
          <div>
            <strong>Comentario del {who.one}</strong>
            <p>{workout.notes}</p>
          </div>
        </blockquote>
      )}
      {paged && (
        <div className="wr-tabs" role="group" aria-label="Ejercicio a la vista">
          {workout.exercises.map((exercise, index) => {
            const completed = exercise.sets.filter(setDone).length;
            return (
              <button
                key={exercise.id}
                type="button"
                aria-pressed={index === shown}
                onClick={() => setPicked(index)}
              >
                <span>
                  {index + 1}. {nameOf(exercise)}
                </span>
                <small data-short={completed < exercise.sets.length || undefined}>
                  {completed}/{exercise.sets.length}
                </small>
              </button>
            );
          })}
          {skipped.map((p, i) => (
            <button
              key={`skipped-${i}`}
              type="button"
              aria-pressed={workout.exercises.length + i === shown}
              onClick={() => setPicked(workout.exercises.length + i)}
            >
              <span>{p.exerciseName ?? exerciseName(p.exerciseId)}</span>
              <small data-short="">No lo hizo</small>
            </button>
          ))}
        </div>
      )}
      <ol className="wr-list" data-paged={paged || undefined}>
        {workout.exercises.map((exercise, index) => {
          const matches = prescribed.filter((p) => sameVariant(p, exercise));
          const target = matches.length === 1 ? matches[0] : undefined;
          const name = target?.exerciseName ?? exerciseName(exercise.exerciseId);
          // Each logged set faces its own target: warm-ups with warm-ups, work sets in order.
          const rows = target ? rowsOf(target) : [];
          const pools = {
            warm: rows.filter((row) => row.kind === 'WARMUP'),
            work: rows.filter((row) => row.kind !== 'WARMUP'),
          };
          const goals = exercise.sets.map((set) =>
            (set.type === 'warmup' ? pools.warm : pools.work).shift(),
          );
          // Work sets count 1, 2, 3… on their own; warm-ups and the rest carry their letter.
          let work = 0;
          const unit = doseUnit({ exerciseId: exercise.exerciseId, exerciseName: name });
          const cardio =
            exercise.sets.some((set) => set.duration || set.distance) &&
            exercise.sets.every((set) => !set.reps && !set.weight);
          const numbers = exercise.sets.map((set) => (TAGS[set.type] ? 0 : ++work));
          const completed = exercise.sets.filter(setDone).length;
          const variant = [exercise.variant?.machine, exercise.variant?.grip]
            .filter((v) => v?.trim())
            .join(' · ');
          const gif = gifs.get(exercise.exerciseId);
          return (
            <li key={exercise.id} className="wr-card" hidden={paged && index !== shown}>
              <header className="wr-head">
                <span className="wr-media" aria-hidden="true">
                  <ExerciseStill src={gif} size={16} />
                </span>
                <span className="wr-name">
                  <strong>
                    {index + 1}. {name}
                  </strong>
                  {(variant || target) && (
                    <small>
                      {variant}
                      {variant && target && ' · '}
                      {target && <PrescriptionSummary exercise={target} />}
                    </small>
                  )}
                </span>
                <span
                  className="wr-count"
                  data-short={completed < exercise.sets.length || undefined}
                >
                  {completed}/{exercise.sets.length}
                </span>
                {linkId && (
                  <button
                    type="button"
                    className="set-icon"
                    aria-label={`Evolución de ${name}`}
                    title="Evolución"
                    aria-expanded={curve === exercise.id}
                    onClick={() => setCurve(curve === exercise.id ? null : exercise.id)}
                  >
                    <ChartLine size={16} aria-hidden />
                  </button>
                )}
              </header>
              {linkId && curve === exercise.id && (
                <ExerciseCurve linkId={linkId} exerciseId={exercise.exerciseId} unit={unit} />
              )}
              {exercise.notes && <p className="wr-note">{exercise.notes}</p>}
              <TechniqueVideoLink exercise={exercise} />
              <table className="wr-sets" data-target={target ? '' : undefined}>
                <caption className="sr-only">Series de {name}</caption>
                <thead>
                  <tr>
                    <th scope="col">
                      <span className="sr-only">Serie</span>
                    </th>
                    {target && <th scope="col">Pauta</th>}
                    <th scope="col">{cardio || unit ? 'Tiempo' : 'Reps'}</th>
                    <th scope="col">Esfuerzo</th>
                    <th scope="col">{cardio ? 'Distancia' : 'Carga'}</th>
                  </tr>
                </thead>
                <tbody>
                  {exercise.sets.map((set, i) => {
                    const goal = goals[i];
                    const rir = !!set.rir?.trim();
                    const actual = rir ? num(set.rir) : num(set.rpe);
                    const shortReps =
                      set.completed &&
                      goal?.reps != null &&
                      (unit === 'min' ? clockMinutes(set.duration) : num(set.reps)) < goal.reps;
                    const goalKg =
                      goal?.load?.mode === 'KG' ? goal.load.amount : goal?.load?.resolvedKg;
                    const shortLoad = set.completed && goalKg != null && num(set.weight) < goalKg;
                    const expected = rir ? goal?.rir : goal?.rpe;
                    const delta =
                      set.completed &&
                      set.type !== 'warmup' &&
                      expected != null &&
                      Number.isFinite(actual)
                        ? Math.round((actual - expected) * 10) / 10
                        : null;
                    const harder = delta != null && (rir ? delta < 0 : delta > 0);
                    const tag = TAGS[set.type];
                    return (
                      <tr key={set.id} data-skipped={set.completed ? undefined : ''}>
                        <th scope="row">
                          <span className="wr-num" data-kind={set.type} title={tag?.label}>
                            {tag?.tag ?? numbers[i]}
                          </span>
                          <span className="sr-only">
                            Serie {i + 1}
                            {tag ? `, ${tag.label}` : ''}
                            {set.completed ? '' : ', sin completar'}
                          </span>
                        </th>
                        {target && <td className="wr-goal">{goalText(goal, unit)}</td>}
                        <td data-warn={shortReps || undefined}>
                          {set.reps
                            ? `${set.reps}${unit === 's' ? ' s' : ''}`
                            : set.duration
                              ? clockText(set.duration)
                              : '—'}
                          {shortReps && <span className="sr-only"> (por debajo del objetivo)</span>}
                        </td>
                        <td>
                          {rir
                            ? `RIR ${formatAmount(set.rir ?? '')}`
                            : set.rpe
                              ? `RPE ${formatAmount(set.rpe)}`
                              : '—'}
                          {delta != null && delta !== 0 && (
                            <span
                              className="wr-delta"
                              // RIR counts down and RPE up: the arrow says harder or easier in both.
                              data-harder={harder || undefined}
                              title={`${harder ? 'Más duro' : 'Más fácil'} de lo pautado`}
                            >
                              {harder ? '↑' : '↓'}
                              {formatAmount(Math.abs(delta))}
                            </span>
                          )}
                        </td>
                        <td data-warn={shortLoad || undefined}>
                          {set.weight
                            ? `${formatAmount(set.weight)} kg${goal?.load?.unit === 'EACH' ? '/manc.' : ''}`
                            : set.distance
                              ? `${formatAmount(set.distance)} km`
                              : '—'}
                        </td>
                      </tr>
                    );
                  })}
                  {exercise.sets
                    .map((set, i) => ({ set, i }))
                    .filter(({ set }) => !set.completed && set.skipReason)
                    .map(({ set, i }) => (
                      <tr key={`${set.id}-why`} className="wr-why">
                        <td colSpan={target ? 5 : 4}>
                          Serie {i + 1} sin hacer: {set.skipReason}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </li>
          );
        })}
        {skipped.map((p, i) => (
          <PlannedCard
            key={`skipped-${i}`}
            exercise={p}
            name={p.exerciseName ?? exerciseName(p.exerciseId)}
            gif={gifs.get(p.exerciseId)}
            badge="No lo hizo"
            hidden={paged && workout.exercises.length + i !== shown}
          />
        ))}
      </ol>
    </div>
  );
}

function PlannedCard({
  exercise,
  name,
  gif,
  badge,
  index,
  hidden,
}: {
  exercise: ProgramExercise;
  name: string;
  gif?: string;
  badge?: string;
  index?: number;
  hidden?: boolean;
}) {
  return (
    <li className="wr-card" data-skipped={badge ? '' : undefined} hidden={hidden}>
      <header className="wr-head">
        <span className="wr-media" aria-hidden="true">
          <ExerciseStill src={gif} size={16} />
        </span>
        <span className="wr-name">
          <strong>
            {index != null && `${index + 1}. `}
            {name}
          </strong>
          <small>
            {[exercise.variantMachine, exercise.variantGrip].filter(Boolean).join(' · ')}
            {(exercise.variantMachine || exercise.variantGrip) && ' · '}
            <PrescriptionSummary exercise={exercise} />
          </small>
        </span>
        {badge && (
          <span className="wr-count" data-short="">
            {badge}
          </span>
        )}
      </header>
      {exercise.notes && <p className="wr-note">{exercise.notes}</p>}
    </li>
  );
}

/** What was prescribed for a day nobody logged: the same cards, without sets to compare. */
export function PlannedExercises({
  exercises,
  exerciseName,
}: {
  exercises: ProgramExercise[];
  exerciseName: (id: string) => string;
}) {
  const catalog = useExerciseCatalog().data;
  const gifs = new Map(
    [...BASE_EXERCISES, ...(Array.isArray(catalog) ? catalog : [])].map((e) => [e.id, e.gifUrl]),
  );
  return (
    <ol className="wr-list">
      {exercises.map((exercise, i) => (
        <PlannedCard
          key={i}
          index={i}
          exercise={exercise}
          name={exercise.exerciseName ?? exerciseName(exercise.exerciseId)}
          gif={gifs.get(exercise.exerciseId)}
        />
      ))}
    </ol>
  );
}
