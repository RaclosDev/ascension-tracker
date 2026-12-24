import { formatAmount } from '@/utils/formatNumber';
import { BackCloses } from '@/hooks/use-back-closes';
import { useEffect, useMemo } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { format } from 'date-fns';
import {
  ChevronLeft,
  ChevronRight,
  MessageSquareQuote,
  Pencil,
  Repeat2,
  Trash2,
  X,
} from 'lucide-react';
import { TechniqueVideoLink } from './TechniqueVideo';
import { WorkoutExerciseVariant } from './WorkoutExerciseDetail';
import { buildWorkoutRecords, isRecordSet, workoutVariantKey } from '@/utils/workoutRecords';
import {
  Dialog,
  DialogClose,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  completedSets,
  missedLift,
  formatDayLong,
  formatSessionLength,
  loadText,
  sessionLoad,
  setDone,
  clockText,
} from '@/lib/workout/format';
import { sessionName } from '@/lib/workout/sessionName';
import type {
  CompletedWorkout,
  Exercise,
  RecentWorkout,
  WorkoutExercise,
  WorkoutSet,
} from '@/lib/workout/types';
import { capitalizeFirst } from '@/utils/dateHelper';
import { useWorkoutComments } from '@/lib/coach/comments';
import { markCommentsRead } from '@/lib/coach/checkins';
import { personName } from '@/lib/coach/api';
import '../../styles/workout-review.css';
import '../../styles/workout-history-detail.css';
import { doseUnit } from '@/lib/workout/hold';
import { useReturnFocus } from '@/hooks/use-return-focus';
import { CommentReply } from '@/components/coach/CommentReply';
import { ExerciseStill } from '@/components/workout/ExerciseStill';

type Props = {
  detail: CompletedWorkout | null;
  /** The last year of workouts, which the records compare against. */
  history: RecentWorkout[];
  catalog: Map<string, Exercise>;
  showRpe: boolean;
  setDetailId: (id: string | null) => void;
  setDeletingId: (id: string) => void;
  startFromHistory: (workout: CompletedWorkout) => void;
  onEdit?: (workout: CompletedWorkout) => void;
  /** The ones beside it in the list it was opened from; missing when it is not in it. */
  beside?: { older?: string; newer?: string };
};

const TAGS: Partial<Record<WorkoutSet['type'], { tag: string; label: string }>> = {
  warmup: { tag: 'C', label: 'calentamiento' },
  drop: { tag: 'D', label: 'descendente' },
  failure: { tag: 'F', label: 'al fallo' },
};

const kgNum = (v: unknown) => {
  const n = Number.parseFloat(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};

/** The heaviest completed set of an exercise, "100 kg × 7", or nothing for cardio and bodyweight. */
function topSet(ex: WorkoutExercise) {
  let best: WorkoutSet | null = null;
  for (const s of ex.sets) {
    if (!s.completed || s.type === 'warmup' || missedLift(s) || kgNum(s.weight) <= 0) continue;
    if (!best || kgNum(s.weight) > kgNum(best.weight)) best = s;
  }
  return best ? `${formatAmount(best.weight)} kg × ${best.reps || '—'}` : null;
}

/** A finished session: the figures on top, each exercise as a card with its sets, actions at hand. */
export function WorkoutHistoryDetail({
  detail,
  history,
  catalog,
  showRpe,
  setDetailId,
  setDeletingId,
  startFromHistory,
  onEdit,
  beside,
}: Props) {
  const { mark, ...focus } = useReturnFocus();
  const records = useMemo(
    () =>
      detail
        ? // Only weights and variants are read, which the short version has too.
          buildWorkoutRecords(history as CompletedWorkout[], detail.id)
        : new Map<string, number>(),
    [history, detail],
  );

  const prs = detail
    ? detail.exercises.reduce((n, ex) => {
        const best = records.get(workoutVariantKey(ex.exerciseId, ex.variant)) ?? 0;
        return n + (ex.sets.some((s) => isRecordSet(s, best)) ? 1 : 0);
      }, 0)
    : 0;

  return (
    <Dialog open={!!detail} onOpenChange={(o) => !o && setDetailId(null)}>
      {detail ? (
        <DialogPortal>
          <DialogOverlay />
          <DialogPrimitive.Content className="hd" aria-describedby={undefined} {...focus}>
            <BackCloses />
            {mark}
            <header className="hd-head">
              <DialogTitle className="hd-name">
                {sessionName(detail, (id) => catalog.get(id)?.name)}
              </DialogTitle>
              <p className="hd-date">
                {capitalizeFirst(formatDayLong(detail.startedAt))} ·{' '}
                {format(detail.startedAt, 'HH:mm')}
              </p>
            </header>
            <div className="hd-actions">
              <button
                type="button"
                className="btn btn-primary hd-repeat"
                onClick={() => startFromHistory(detail)}
              >
                <Repeat2 size={18} aria-hidden /> Repetir entrenamiento
              </button>
              {onEdit && (
                <button
                  type="button"
                  className="btn btn-secondary hd-icon"
                  onClick={() => onEdit(detail)}
                  aria-label="Editar entrenamiento"
                  title="Editar entrenamiento"
                >
                  <Pencil size={18} aria-hidden />
                </button>
              )}
              <button
                type="button"
                className="btn btn-secondary hd-icon hd-delete"
                onClick={() => setDeletingId(detail.id)}
                aria-label="Borrar entrenamiento"
                title="Borrar entrenamiento"
              >
                <Trash2 size={18} aria-hidden />
              </button>
            </div>
            <div className="hd-tools">
              {beside &&
                (
                  [
                    ['Entreno anterior', beside.older, ChevronLeft],
                    ['Entreno siguiente', beside.newer, ChevronRight],
                  ] as const
                ).map(([label, id, Icon]) => (
                  <button
                    key={label}
                    type="button"
                    className="hd-icon"
                    aria-label={label}
                    title={label}
                    disabled={!id}
                    onClick={() => id && setDetailId(id)}
                  >
                    <Icon size={20} aria-hidden />
                  </button>
                ))}
              <DialogClose className="hd-icon" aria-label="Cerrar">
                <X size={20} aria-hidden />
              </DialogClose>
            </div>

            <dl className="hd-stats">
              <div>
                <dt>Duración</dt>
                <dd>{formatSessionLength(detail.finishedAt - detail.startedAt)}</dd>
              </div>
              <div>
                <dt>{sessionLoad(detail.exercises, catalog).label}</dt>
                <dd>{loadText(sessionLoad(detail.exercises, catalog)).replace(' reps', '')}</dd>
              </div>
              <div>
                <dt>Series</dt>
                <dd>{completedSets(detail.exercises)}</dd>
              </div>
              <div>
                <dt>Ejercicios</dt>
                <dd>{detail.exercises.filter((ex) => ex.sets.some(setDone)).length}</dd>
              </div>
              {prs > 0 && (
                <div data-pr="">
                  <dt title="Mejor peso de los últimos 12 meses">Récords</dt>
                  <dd>{prs}</dd>
                </div>
              )}
            </dl>

            <div className="hd-body" key={detail.id}>
              {(detail.notes || null) && (
                <blockquote className="wr-quote">
                  <MessageSquareQuote size={16} aria-hidden />
                  <div>
                    <strong>Tu nota</strong>
                    <p>{detail.notes}</p>
                  </div>
                </blockquote>
              )}
              <CoachComments workoutId={detail.id} />

              <ol className="wr-list hd-list">
                {detail.exercises.map((ex, index) => (
                  <ExerciseCard
                    key={ex.id}
                    ex={ex}
                    index={index}
                    meta={catalog.get(ex.exerciseId)}
                    best={records.get(workoutVariantKey(ex.exerciseId, ex.variant)) ?? 0}
                    showRpe={showRpe}
                  />
                ))}
              </ol>
            </div>
          </DialogPrimitive.Content>
        </DialogPortal>
      ) : null}
    </Dialog>
  );
}

function ExerciseCard({
  ex,
  index,
  meta,
  best,
  showRpe,
}: {
  ex: WorkoutExercise;
  index: number;
  meta?: Exercise;
  best: number;
  showRpe: boolean;
}) {
  const name = meta?.name ?? 'Ejercicio eliminado';
  const unit = doseUnit({
    exerciseId: ex.exerciseId,
    exerciseName: meta?.name,
    muscle: meta?.muscle,
  });
  const isCardio = unit === 'min';
  const done = ex.sets.filter(setDone).length;
  const top = isCardio ? null : topSet(ex);
  const pr = ex.sets.some((s) => isRecordSet(s, best));
  let work = 0;
  // A set neither done nor filled in has nothing to say: the count above already misses it.
  const shown = ex.sets.filter(
    (s) => s.completed || s.weight || s.reps || s.distance || s.duration,
  );
  return (
    <li className="wr-card hd-card">
      <header className="wr-head">
        <span className="wr-media" aria-hidden="true">
          <ExerciseStill src={meta?.gifUrl} size={16} />
        </span>
        <span className="wr-name">
          <strong>
            {index + 1}. {name}
          </strong>
          <small>
            {ex.supersetId && <span className="hd-tag">Superserie</span>}
            {done} de {ex.sets.length} {ex.sets.length === 1 ? 'serie' : 'series'}
            {top && <> · mejor {top}</>}
          </small>
        </span>
        {pr && <span className="hd-pr">Récord</span>}
      </header>
      <WorkoutExerciseVariant variant={ex.variant} />
      {ex.notes && <p className="wr-note">{ex.notes}</p>}
      <TechniqueVideoLink exercise={ex} />
      {shown.length > 0 && (
        <table className="wr-sets hd-sets">
          <caption className="sr-only">Series de {name}</caption>
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">Serie</span>
              </th>
              <th scope="col">{isCardio ? 'Km' : 'Kg'}</th>
              <th scope="col">{isCardio ? 'Min' : unit === 's' ? 'Seg' : 'Reps'}</th>
              {showRpe && <th scope="col">Esfuerzo</th>}
              <th scope="col">
                <span className="sr-only">Récord</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((s, i) => {
              const tag = TAGS[s.type];
              const number = tag ? tag.tag : ++work;
              const isPr = isRecordSet(s, best);
              return (
                <tr key={s.id} data-skipped={s.completed ? undefined : ''}>
                  <th scope="row">
                    <span className="wr-num" data-kind={s.type}>
                      {number}
                    </span>
                    <span className="sr-only">
                      Serie {i + 1}
                      {tag ? `, ${tag.label}` : ''}
                      {s.completed ? '' : ', sin completar'}
                    </span>
                  </th>
                  <td>
                    {formatAmount((isCardio ? s.distance : kgNum(s.weight) > 0 && s.weight) || '—')}
                  </td>
                  <td>{(isCardio ? clockText(s.duration) : s.reps) || '—'}</td>
                  {showRpe && (
                    <td className="hd-effort">
                      {s.rir != null && s.rir !== ''
                        ? `RIR ${formatAmount(s.rir)}`
                        : s.rpe
                          ? `RPE ${formatAmount(s.rpe)}`
                          : '—'}
                    </td>
                  )}
                  <td className="hd-pr-cell">{isPr && <span className="hd-pr">PR</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </li>
  );
}

/** What the coach said about a workout done from their program. */
function CoachComments({ workoutId }: { workoutId: string }) {
  const comments = useWorkoutComments(workoutId);
  useEffect(() => {
    if (comments.data?.length) markCommentsRead(comments.data);
  }, [comments.data]);
  if (!comments.data?.length) return null;
  return (
    <>
      {comments.data.map((c) => (
        <blockquote key={c.coach.email} className="wr-quote">
          <MessageSquareQuote size={16} aria-hidden />
          <div>
            <strong>Comentario de {personName(c.coach)}</strong>
            <p>{c.text}</p>
            {c.id && <CommentReply id={c.id} reply={c.reply} open={c.canReply} />}
          </div>
        </blockquote>
      ))}
    </>
  );
}
