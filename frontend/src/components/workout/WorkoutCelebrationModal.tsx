import { summarizeWorkoutExercises, formatWorkoutDuration } from '../../utils/workoutSummary';
import { formatAmount } from '../../utils/formatNumber';
import { useState, useEffect, useMemo } from 'react';
import {
  Trophy,
  Clock,
  Dumbbell,
  Share2,
  Check,
  X,
  Medal,
  Layers,
  Loader2,
  FileText,
  Calendar,
} from 'lucide-react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { BackCloses } from '@/hooks/use-back-closes';
import { haptics } from '@/lib/haptics';
import { capitalizeFirst } from '@/utils/dateHelper';
import { formatKg, sessionVolume, completedSets, formatDayLong } from '@/lib/workout/format';
import { RECORD_DAYS, useRecentWorkouts } from '@/lib/workout/api';
import { useExerciseMap } from '@/lib/workout/use-exercise-map';
import type { CompletedWorkout, ActiveWorkout, WorkoutExercise } from '@/lib/workout/types';
import { NumberInput } from '@/components/ui/number-input';
import { exerciseThumb } from '@/lib/workout/exerciseThumb';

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
      return Math.max(1, Math.round((end - currentWorkout.startedAt) / 60000));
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

  const totalVolumeKg = sessionVolume(exercises);
  const totalCompletedSets = completedSets(exercises);
  // One per exercise, as in the history: three sets at a new weight are one record.
  const totalPrsCount = completedExercisesList.filter((ex) => ex.hasPr).length;

  const dateLabel = formatDayLong(
    'startedAt' in currentWorkout && currentWorkout.startedAt
      ? currentWorkout.startedAt
      : Date.now(),
  );

  const handleShare = async () => {
    haptics.light();
    const workoutTitle = customName.trim() || currentWorkout.name || 'Entrenamiento';
    const exercisesNames = completedExercisesList.map((e) => e.name).join(', ');
    const shareText = `¡He completado "${workoutTitle}" en Ascension Tracker!\n${formatKg(totalVolumeKg)} levantados • ${totalCompletedSets} series • ${customDuration} min\n${exercisesNames}`;

    if (typeof navigator !== 'undefined' && 'share' in navigator) {
      try {
        await navigator.share({
          title: `Ascension Tracker - ${workoutTitle}`,
          text: shareText,
        });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(shareText);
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

  const isInteractiveFinish = !!onSave;

  return (
    <DialogPrimitive.Root
      open
      onOpenChange={(next) => {
        if (!next && !isSaving) handleClose();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[250] flex items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-md fade-in overflow-hidden">
          <DialogPrimitive.Content
            aria-describedby={undefined}
            // The review of the sets left opens on top; a tap outside must not close a half-filled form.
            onInteractOutside={(event) => event.preventDefault()}
            // The keyboard would cover the summary on a phone: focus goes to the panel, not to a field.
            onOpenAutoFocus={(event) => {
              event.preventDefault();
              (event.currentTarget as HTMLElement).focus();
            }}
            className="relative outline-none w-full h-[100dvh] sm:h-auto sm:max-h-[90vh] sm:max-w-lg rounded-none sm:rounded-3xl border-0 sm:border border-white/10 flex flex-col shadow-2xl overflow-hidden bg-[#0D0D10]"
          >
            <BackCloses />
            {/* Modal Top Navigation Bar */}
            <div className="relative flex items-center justify-between px-5 pt-[calc(1rem+env(safe-area-inset-top,0px))] pb-3.5 border-b border-white/[0.08] flex-shrink-0 z-10">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[var(--accent-glow)] border border-[var(--accent-primary)]/20 flex items-center justify-center text-[var(--accent-primary-light)] shadow-sm">
                  <Trophy size={16} />
                </div>
                <div>
                  <DialogPrimitive.Title className="text-base font-bold text-white tracking-tight leading-tight">
                    Finalizar sesión
                  </DialogPrimitive.Title>
                  <p className="text-[0.6875rem] text-zinc-400">{capitalizeFirst(dateLabel)}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleClose}
                className="close-btn"
                aria-label="Cerrar resumen"
              >
                <X size={16} />
              </button>
            </div>

            {/* Scrollable Content Body */}
            <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 overscroll-contain">
              {/* Workout Name Field */}
              <div>
                <label
                  htmlFor="finish-workout-name"
                  className="block mb-1.5 text-xs font-semibold text-zinc-300"
                >
                  Nombre del entrenamiento
                </label>
                <input
                  id="finish-workout-name"
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  disabled={isSaving}
                  placeholder="Nombre del entrenamiento"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900/90 border border-white/10 text-white text-sm font-semibold focus:border-[var(--accent-primary)] focus:outline-none transition-colors"
                />
              </div>

              {/* Workout Date & Time Field */}
              <div>
                <label
                  htmlFor="finish-workout-date"
                  className="block mb-1.5 text-xs font-semibold text-zinc-300"
                >
                  Fecha y hora del entrenamiento
                </label>
                <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-zinc-900/90 border border-white/10 focus-within:border-[var(--accent-primary)] focus-within:ring-1 focus-within:ring-[var(--accent-primary)] transition-[color,background-color,border-color,opacity,transform,filter]">
                  <Calendar size={15} className="text-[var(--accent-primary-light)] shrink-0" />
                  <input
                    id="finish-workout-date"
                    type="datetime-local"
                    value={customDateTime}
                    onChange={(e) => setCustomDateTime(e.target.value)}
                    disabled={isSaving}
                    className="w-full bg-transparent text-white font-medium focus:outline-none text-sm cursor-pointer"
                  />
                </div>
              </div>

              {/* Duration & Exercise Count Row */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="finish-workout-duration"
                    className="block mb-1.5 text-xs font-semibold text-zinc-300"
                  >
                    Duración (min)
                  </label>
                  <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-zinc-900/90 border border-white/10 focus-within:border-[var(--accent-primary)] focus-within:ring-1 focus-within:ring-[var(--accent-primary)] transition-[color,background-color,border-color,opacity,transform,filter]">
                    <Clock size={15} className="text-[var(--accent-primary-light)] shrink-0" />
                    <NumberInput
                      id="finish-workout-duration"
                      min="1"
                      value={customDuration}
                      onValueChange={(n) => setCustomDuration(Math.max(1, Math.round(n)))}
                      disabled={isSaving}
                      className="w-full bg-transparent text-white font-semibold focus:outline-none tabular-nums text-sm"
                    />
                    <span className="text-zinc-500 text-xs">min</span>
                  </div>
                </div>

                <div>
                  <span className="block mb-1.5 text-xs font-semibold text-zinc-300">
                    Ejercicios
                  </span>
                  <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-zinc-900/90 border border-white/10 text-white text-sm font-semibold">
                    <Layers size={15} className="text-zinc-400 shrink-0" />
                    <span className="tabular-nums">{completedExercisesList.length}</span>
                    <span className="text-zinc-500 text-xs font-normal">
                      {completedExercisesList.length === 1 ? 'ejercicio' : 'ejercicios'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Core Metric Cards (Volumen, Tiempo, Series) */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="p-3 rounded-xl bg-zinc-900/60 border border-white/5 flex flex-col items-center justify-center text-center">
                  <span className="text-[11px] font-semibold text-zinc-400 mb-1">Volumen</span>
                  <span className="text-sm sm:text-base font-extrabold text-white tabular-nums">
                    {formatKg(totalVolumeKg)}
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-zinc-900/60 border border-white/5 flex flex-col items-center justify-center text-center">
                  <span className="text-[11px] font-semibold text-zinc-400 mb-1">Tiempo</span>
                  <span className="text-sm sm:text-base font-extrabold text-white tabular-nums">
                    {formatWorkoutDuration(customDuration)}
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-zinc-900/60 border border-white/5 flex flex-col items-center justify-center text-center">
                  <span className="text-[11px] font-semibold text-zinc-400 mb-1">Series</span>
                  <span className="text-sm sm:text-base font-extrabold text-white tabular-nums">
                    {totalCompletedSets} {totalCompletedSets === 1 ? 'serie' : 'series'}
                  </span>
                </div>
              </div>

              {totalPrsCount > 0 && (
                <div className="p-3.5 rounded-xl bg-[var(--accent-glow)] border border-[var(--accent-primary)]/20 flex items-center gap-3">
                  <div className="w-8 h-8 rounded-xl bg-[var(--accent-primary)]/20 flex items-center justify-center text-[var(--accent-primary-light)] shrink-0">
                    <Medal size={16} aria-hidden />
                  </div>
                  <div>
                    <span className="text-xs font-bold text-[var(--accent-primary-light)] block">
                      ¡{totalPrsCount} {totalPrsCount === 1 ? 'récord' : 'récords'} del último año!
                    </span>
                    <p className="text-[0.6875rem] text-zinc-300">
                      Has superado tu mejor peso de los últimos 12 meses.
                    </p>
                  </div>
                </div>
              )}

              {/* Exercises Breakdown Section */}
              <div>
                <span className="block mb-2 text-xs font-semibold text-zinc-300">
                  Desglose por ejercicios ({completedExercisesList.length})
                </span>

                {completedExercisesList.length === 0 ? (
                  <div className="p-4 rounded-xl bg-zinc-900/60 border border-white/5 text-center text-xs text-zinc-500">
                    No hay series marcadas como completadas en esta sesión.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {completedExercisesList.map((item) => (
                      <div
                        key={item.id}
                        className="p-3 rounded-xl bg-zinc-900/60 border border-white/5 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          {item.gifUrl ? (
                            <img
                              src={exerciseThumb(item.gifUrl)}
                              alt=""
                              loading="lazy"
                              decoding="async"
                              className="w-10 h-10 rounded-xl object-cover bg-[var(--bg-secondary)] border border-white/10 shrink-0"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-zinc-400 shrink-0">
                              <Dumbbell size={18} />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs sm:text-sm font-bold text-white line-clamp-1">
                                {item.name}
                              </span>
                              {item.hasPr && (
                                <span className="px-1.5 py-0.5 rounded-full bg-[var(--accent-glow)] border border-[var(--accent-primary)]/30 text-[0.625rem] font-bold text-[var(--accent-primary-light)]">
                                  PR
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 text-[0.6875rem] text-zinc-400 mt-0.5">
                              <span>
                                {item.completedSetsCount}{' '}
                                {item.completedSetsCount === 1 ? 'serie' : 'series'}
                              </span>
                              <span>•</span>
                              <span className="tabular-nums">{formatKg(item.volume)}</span>
                            </div>
                          </div>
                        </div>

                        {item.bestSet && (
                          <div className="px-2.5 py-1.5 rounded-lg bg-zinc-800/80 border border-white/10 text-right shrink-0">
                            <span className="text-[10px] text-zinc-400 font-medium block">
                              Mejor serie
                            </span>
                            <span className="text-xs font-bold text-white tabular-nums">
                              {item.bestSet.weight
                                ? `${formatAmount(item.bestSet.weight)} kg × `
                                : ''}
                              {item.bestSet.reps || '—'}
                            </span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Session Notes Input */}
              <div>
                <label
                  htmlFor="finish-workout-notes"
                  className="block mb-1.5 text-xs font-semibold text-zinc-300 flex items-center gap-1.5"
                >
                  <FileText size={12} />
                  <span>Notas de la sesión (opcional)</span>
                </label>
                <textarea
                  id="finish-workout-notes"
                  rows={2}
                  value={customNotes}
                  onChange={(e) => setCustomNotes(e.target.value)}
                  disabled={isSaving}
                  placeholder="¿Sensaciones, fatiga, material o notas de entrenamiento?..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900/90 border border-white/10 text-white text-xs placeholder:text-zinc-500 focus:border-[var(--accent-primary)] focus:outline-none transition-colors resize-none"
                />
              </div>

              {saveError && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs leading-relaxed">
                  {saveError}
                </div>
              )}
            </div>

            {/* Modal Sticky Bottom Action Footer */}
            <div className="p-4 sm:p-5 border-t border-white/10 bg-[var(--bg-card)] flex flex-col gap-2.5 shrink-0 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
              {isInteractiveFinish ? (
                <>
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={isSaving}
                    className="w-full py-3 rounded-xl bg-[var(--accent-primary)] hover:brightness-110 active:scale-[0.98] font-bold text-[var(--accent-text)] text-sm flex items-center justify-center gap-2 transition-[color,background-color,border-color,opacity,transform,filter] disabled:opacity-50"
                  >
                    {isSaving ? (
                      <>
                        <Loader2 size={18} className="animate-spin" />
                        <span>Guardando…</span>
                      </>
                    ) : (
                      <>
                        <Check size={18} />
                        <span>Guardar</span>
                      </>
                    )}
                  </button>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={handleShare}
                      disabled={isSaving}
                      className="w-full py-2.5 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 active:scale-[0.98] border border-white/10 text-zinc-300 font-medium text-xs flex items-center justify-center gap-1.5 transition-[color,background-color,border-color,opacity,transform,filter]"
                    >
                      <Share2 size={14} />
                      <span>Compartir</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleClose}
                      disabled={isSaving}
                      className="w-full py-2.5 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 active:scale-[0.98] border border-white/10 text-zinc-300 font-medium text-xs flex items-center justify-center gap-1.5 transition-[color,background-color,border-color,opacity,transform,filter]"
                    >
                      <X size={14} />
                      <span>Volver</span>
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      haptics.success();
                      handleClose();
                    }}
                    className="w-full py-3 rounded-xl bg-[var(--accent-primary)] hover:brightness-110 active:scale-[0.98] font-bold text-[var(--accent-text)] text-sm flex items-center justify-center gap-2 transition-[color,background-color,border-color,opacity,transform,filter]"
                  >
                    <Check size={18} />
                    <span>Aceptar y continuar</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleShare}
                    className="w-full py-2.5 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 active:scale-[0.98] border border-white/10 text-zinc-300 font-medium text-xs flex items-center justify-center gap-1.5 transition-[color,background-color,border-color,opacity,transform,filter]"
                  >
                    <Share2 size={14} />
                    <span>Compartir logros</span>
                  </button>
                </>
              )}
            </div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Overlay>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
