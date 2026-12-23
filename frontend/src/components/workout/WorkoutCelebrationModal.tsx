import { summarizeWorkoutExercises } from '../../utils/workoutSummary';
import { formatAmount } from '../../utils/formatNumber';
import { useState, useEffect, useMemo } from 'react';
import toast from 'react-hot-toast';
import { Loader2, Medal, Share2, X } from 'lucide-react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { BackCloses } from '@/hooks/use-back-closes';
import { haptics } from '@/lib/haptics';
import {
  completedSets,
  formatVolume,
  loadText,
  sessionLoad,
  MAX_SESSION_MIN,
  sessionTimeProblem,
  clockText,
} from '@/lib/workout/format';
import { doseUnit } from '@/lib/workout/hold';
import { formatNumber } from '@/utils/formatNumber';
import { RECORD_DAYS, useRecentWorkouts } from '@/lib/workout/api';
import { useExerciseMap } from '@/lib/workout/use-exercise-map';
import type {
  CompletedWorkout,
  ActiveWorkout,
  WorkoutExercise,
  WorkoutSet,
} from '@/lib/workout/types';
import { NumberInput } from '@/components/ui/number-input';
import { ExerciseThumb } from './ExerciseThumbs';
import '@/styles/workout-finish.css';

interface Props {
  open: boolean;
  /** Gets what was typed, so closing to finish a set does not throw it away. */
  onClose: (draft: { name: string; notes: string }) => void;
  // Finishing an active session: interactive review and save.
  activeWorkout?: ActiveWorkout | null;
  onSave?: (
    name: string,
    durationMin: number,
    notes?: string,
    startedAtMs?: number,
  ) => Promise<void> | void;
  isSaving?: boolean;
  saveError?: string | null;
  // Viewing a previously completed workout.
  workout?: CompletedWorkout | null;
}

function toLocalDatetimeString(timestamp: number): string {
  const d = new Date(timestamp);
  const pad = (n: number) => String(n).padStart(2, '0');
  const yyyy = d.getFullYear();
  const mm = pad(d.getMonth() + 1);
  const dd = pad(d.getDate());
  const hh = pad(d.getHours());
  const min = pad(d.getMinutes());
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

function fromLocalDatetimeString(str: string): number {
  if (!str) return Date.now();
  const d = new Date(str);
  return isNaN(d.getTime()) ? Date.now() : d.getTime();
}

/** The best set of an exercise as it is done: «100 × 5», «12 reps», «60 s» or «5 km · 25:00». */
function setText(set: WorkoutSet, exerciseId: string, exerciseName: string) {
  if (set.distance || set.duration)
    return [
      Number(set.distance) > 0 && `${formatAmount(set.distance ?? 0)} km`,
      clockText(set.duration),
    ]
      .filter(Boolean)
      .join(' · ');
  if (Number(set.weight) > 0) return `${formatAmount(set.weight)} × ${set.reps || '—'}`;
  return `${set.reps || '—'} ${doseUnit({ exerciseId, exerciseName }) === 's' ? 's' : 'reps'}`;
}

export function WorkoutCelebrationModal({
  open,
  onClose,
  activeWorkout,
  onSave,
  isSaving = false,
  saveError = null,
  workout,
}: Props) {
  const { data: recentWorkouts = [] } = useRecentWorkouts(RECORD_DAYS);
  const catalog = useExerciseMap();

  const currentWorkout = activeWorkout || workout;

  // Local editable form fields for active finishing flow
  const initialDurationMin = useMemo(() => {
    if (!currentWorkout) return 45;
    if ('startedAt' in currentWorkout && currentWorkout.startedAt) {
      const end =
        'editingFinishedAt' in currentWorkout && currentWorkout.editingFinishedAt
          ? currentWorkout.editingFinishedAt
          : 'finishedAt' in currentWorkout && currentWorkout.finishedAt
            ? currentWorkout.finishedAt
            : Date.now();
      const minutes = Math.max(1, Math.round((end - currentWorkout.startedAt) / 60000));
      // Left open since another day: an hour to correct beats a figure nobody trained.
      return minutes > MAX_SESSION_MIN ? 60 : minutes;
    }
    return 45;
  }, [currentWorkout]);

  const [customName, setCustomName] = useState('');
  const [customDuration, setCustomDuration] = useState(initialDurationMin);
  const [customNotes, setCustomNotes] = useState('');
  const [customDateTime, setCustomDateTime] = useState('');

  // Fill the form once, in the same render that opens the modal, so nothing typed into it
  // is overwritten later by changes to the running session.
  const [filled, setFilled] = useState(false);
  if (!open && filled) setFilled(false);
  if (open && currentWorkout && !filled) {
    setFilled(true);
    setCustomName(currentWorkout.name?.trim() || 'Entrenamiento');
    setCustomDuration(initialDurationMin);
    setCustomNotes(currentWorkout.notes || '');
    setCustomDateTime(
      toLocalDatetimeString(
        'startedAt' in currentWorkout && currentWorkout.startedAt
          ? currentWorkout.startedAt
          : new Date().getTime(),
      ),
    );
  }

  useEffect(() => {
    if (open) haptics.celebration();
  }, [open]);

  if (!open || !currentWorkout) return null;

  const exercises: WorkoutExercise[] = currentWorkout.exercises || [];

  const completedExercisesList = summarizeWorkoutExercises(exercises, catalog, recentWorkouts);

  const totalCompletedSets = completedSets(exercises);
  const load = sessionLoad(exercises, catalog);
  // One per exercise, as in the history: three sets at a new weight are one record.
  const totalPrsCount = completedExercisesList.filter((ex) => ex.hasPr).length;

  const wrongTime = sessionTimeProblem(fromLocalDatetimeString(customDateTime), customDuration);

  const handleShare = async () => {
    haptics.light();
    const workoutTitle = customName.trim() || currentWorkout.name || 'Entrenamiento';
    const exercisesNames = completedExercisesList.map((e) => e.name).join(', ');
    const shareText = `¡He completado "${workoutTitle}" en Ascension Tracker!\n${loadText(load)} • ${totalCompletedSets} series • ${customDuration} min\n${exercisesNames}`;

    if (typeof navigator !== 'undefined' && 'share' in navigator) {
      try {
        await navigator.share({
          title: `Ascension Tracker - ${workoutTitle}`,
          text: shareText,
        });
        return;
      } catch (error) {
        // Closed without choosing: nothing was asked for. Anything else falls back to the clipboard.
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(shareText);
      toast.success('Copiado');
    }
  };

  const handleClose = () => onClose({ name: customName, notes: customNotes });

  const handleSave = () => {
    if (onSave) {
      const selectedStartedAt = fromLocalDatetimeString(customDateTime);
      onSave(customName, customDuration, customNotes, selectedStartedAt);
    } else {
      handleClose();
    }
  };

  return (
    <DialogPrimitive.Root
      open
      onOpenChange={(next) => {
        if (!next && !isSaving) handleClose();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="finish-overlay fade-in">
          <DialogPrimitive.Content
            aria-describedby={undefined}
            // The review of the sets left opens on top; a tap outside must not close a half-filled form.
            onInteractOutside={(event) => event.preventDefault()}
            // The keyboard would cover the summary on a phone: focus goes to the panel, not to a field.
            onOpenAutoFocus={(event) => {
              event.preventDefault();
              (event.currentTarget as HTMLElement).focus();
            }}
            className="finish"
          >
            <BackCloses />
            <header className="finish-bar">
              <button
                type="button"
                onClick={handleClose}
                disabled={isSaving}
                className="finish-icon"
                aria-label="Volver"
              >
                <X size={20} aria-hidden />
              </button>
              <DialogPrimitive.Title className="sr-only">Finalizar sesión</DialogPrimitive.Title>
              <button
                type="button"
                onClick={handleShare}
                disabled={isSaving}
                className="finish-icon"
                aria-label="Compartir"
              >
                <Share2 size={18} aria-hidden />
              </button>
            </header>

            <div className="finish-body">
              <input
                type="text"
                aria-label="Nombre del entrenamiento"
                value={customName}
                maxLength={120}
                onChange={(e) => setCustomName(e.target.value)}
                disabled={isSaving}
                placeholder="Nombre del entrenamiento"
                className="finish-name"
              />

              <dl className="finish-stats" data-pr={totalPrsCount > 0 || undefined}>
                <div>
                  {/* Bodyweight only: the repetitions are the work done, not «0 kg». */}
                  <dd>{load.value > 0 ? formatNumber(load.value, 2) : '—'}</dd>
                  <dt>{load.unit}</dt>
                </div>
                <div>
                  <dd>{totalCompletedSets}</dd>
                  <dt>{totalCompletedSets === 1 ? 'serie' : 'series'}</dt>
                </div>
                <div>
                  <dd>{formatNumber(customDuration)}</dd>
                  <dt>min</dt>
                </div>
                {totalPrsCount > 0 && (
                  <div className="finish-pr">
                    <dd>{totalPrsCount}</dd>
                    <dt>{totalPrsCount === 1 ? 'récord' : 'récords'}</dt>
                  </div>
                )}
              </dl>

              {completedExercisesList.length === 0 ? (
                <p className="finish-empty">Sin series completadas</p>
              ) : (
                <ul className="finish-list">
                  {completedExercisesList.map((item) => (
                    <li key={item.id}>
                      <ExerciseThumb src={item.gifUrl} />
                      <span className="finish-ex">
                        <strong>{item.name}</strong>
                        <small>
                          {item.completedSetsCount}{' '}
                          {item.completedSetsCount === 1 ? 'serie' : 'series'}
                          {item.volume > 0 && ` · ${formatVolume(item.volume)}`}
                        </small>
                      </span>
                      {item.bestSet && (
                        <span className="finish-best" data-pr={item.hasPr || undefined}>
                          {item.hasPr && <Medal size={14} aria-label="Récord" />}
                          {setText(item.bestSet, item.exerciseId, item.name)}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              <div className="finish-fields">
                <label>
                  <span>Inicio</span>
                  <input
                    type="datetime-local"
                    aria-label="Fecha y hora del entrenamiento"
                    value={customDateTime}
                    onChange={(e) => setCustomDateTime(e.target.value)}
                    disabled={isSaving}
                  />
                </label>
                <label>
                  <span>Duración</span>
                  <span className="finish-unit">
                    <NumberInput
                      aria-label="Duración (min)"
                      min="1"
                      value={customDuration}
                      onValueChange={(n) => setCustomDuration(Math.round(n))}
                      aria-invalid={wrongTime ? true : undefined}
                      disabled={isSaving}
                    />
                    min
                  </span>
                </label>
                {wrongTime && (
                  <p role="alert" className="finish-error">
                    {wrongTime}
                  </p>
                )}
                <textarea
                  id="finish-workout-notes"
                  aria-label="Notas de la sesión"
                  rows={2}
                  value={customNotes}
                  onChange={(e) => setCustomNotes(e.target.value)}
                  disabled={isSaving}
                  placeholder="Notas"
                />
              </div>

              {saveError && (
                <p role="alert" className="finish-error">
                  {saveError}
                </p>
              )}
            </div>

            <footer className="finish-foot">
              <button
                type="button"
                onClick={handleSave}
                disabled={isSaving || !!wrongTime}
                className="btn btn-primary"
              >
                {isSaving ? (
                  <>
                    <Loader2 size={18} className="animate-spin" aria-hidden /> Guardando…
                  </>
                ) : (
                  'Guardar'
                )}
              </button>
            </footer>
          </DialogPrimitive.Content>
        </DialogPrimitive.Overlay>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
