import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { Bookmark, Trash2, Check, X, Save } from 'lucide-react';
import { dismissRestNotifications } from '@/lib/workout/notifications';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { WorkoutCelebrationModal } from '@/components/workout/WorkoutCelebrationModal';
import { IncompleteSetsDialog } from './IncompleteSetsDialog';
import type { ActiveWorkout } from '@/lib/workout/types';
import { editSignature, useWorkoutStore } from '@/lib/workout/store';
import {
  useSaveWorkout,
  refusal,
  useSaveTemplate,
  workoutChangedElsewhere,
  workoutRefused,
} from '@/lib/workout/api';
import { completedSets, sessionMinutes, sessionTimeProblem } from '@/lib/workout/format';
import { haptics } from '@/lib/haptics';

const DIALOG_STYLE = {
  padding: '1.5rem',
  background: 'var(--bg-primary)',
  border: '1px solid var(--border-color)',
  width: '95vw',
  maxWidth: '400px',
  maxHeight: '85dvh',
  overflowY: 'auto',
} as const;

const pendingSets = (workout: ActiveWorkout | null) =>
  workout?.exercises.flatMap((row) => row.sets.flatMap((set) => (set.completed ? [] : [set.id]))) ??
  [];

export function FooterActions() {
  const queryClient = useQueryClient();
  const activeWorkout = useWorkoutStore((s) => s.active);
  const prescribed = !!activeWorkout?.programDayId && !activeWorkout.editingId;
  const isEditing = Boolean(activeWorkout?.editingId);
  const finishWorkout = useWorkoutStore((s) => s.finishWorkout);
  const cancelEditWorkout = useWorkoutStore((s) => s.cancelEditWorkout);
  const discardWorkout = useWorkoutStore((s) => s.discardWorkout);
  const setWorkoutDraft = useWorkoutStore((s) => s.setWorkoutDraft);
  const saveAsTemplate = useWorkoutStore((s) => s.saveAsTemplate);
  const saveWorkoutMutation = useSaveWorkout();
  const saveTemplateMutation = useSaveTemplate();

  // A second tap can land before the button is painted as disabled.
  const savingTemplate = useRef(false);

  /** The name being given to the template; null while nobody is saving one. */
  const [templateName, setTemplateName] = useState<string | null>(null);
  const [finishOpen, setFinishOpen] = useState(false);
  const [finishingWorkout, setFinishingWorkout] = useState<ActiveWorkout | null>(null);
  const [pendingSave, setPendingSave] = useState<(() => void) | null>(null);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [cancelEditOpen, setCancelEditOpen] = useState(false);
  const [emptyOpen, setEmptyOpen] = useState(false);
  const [conflictOpen, setConflictOpen] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const hasExercises = useWorkoutStore((s) => (s.active?.exercises.length ?? 0) > 0);

  /** Sets already empty in the workout that was opened to edit: saving asks only about new ones. */
  const [openedWith] = useState(() => {
    const opened = useWorkoutStore.getState().active;
    return { editing: opened?.editingId, pending: pendingSets(opened) };
  });

  function openFinish() {
    const active = useWorkoutStore.getState().active;
    if (!active) return;
    const hasWork = completedSets(active.exercises) > 0;
    if (!hasWork) {
      haptics.warning();
      setEmptyOpen(true);
      return;
    }

    haptics.medium();
    // Cancel rest timer and notifications so bell sound doesn't ring while in finish modal
    useWorkoutStore.getState().skipRest();
    dismissRestNotifications();

    setSaveError(null);
    setFinishingWorkout(active);
    setFinishOpen(true);
  }

  function requestSave(save: () => void) {
    const active = useWorkoutStore.getState().active;
    const known =
      active?.editingId && active.editingId === openedWith.editing ? openedWith.pending : [];
    if (pendingSets(active).some((id) => !known.includes(id))) {
      setPendingSave(() => save);
    } else save();
  }

  const incompleteReview = pendingSave && activeWorkout && (
    <IncompleteSetsDialog
      workout={activeWorkout}
      onClose={() => setPendingSave(null)}
      onReturn={() => {
        setPendingSave(null);
        setFinishOpen(false);
      }}
      onSave={() => {
        setPendingSave(null);
        pendingSave();
      }}
    />
  );

  function doSaveTemplate(name: string) {
    haptics.light();
    if (savingTemplate.current) return;
    const tpl = saveAsTemplate(name);
    setTemplateName(null);
    if (!tpl) return;
    savingTemplate.current = true;
    saveTemplateMutation.mutate(tpl, {
      onSettled: () => {
        savingTemplate.current = false;
      },
    });
  }

  function handleSaveEdit() {
    const active = useWorkoutStore.getState().active;
    if (!active) return;
    const hasWork = completedSets(active.exercises) > 0;
    if (!hasWork) {
      haptics.warning();
      setEmptyOpen(true);
      return;
    }

    haptics.success();
    const durationMs =
      active.editingFinishedAt && active.startedAt
        ? Math.max(60000, active.editingFinishedAt - active.startedAt)
        : 3600000;

    const record = finishWorkout(active.name, durationMs, active.startedAt);
    if (!record) return;

    // useSaveWorkout already reports a failure with its own toast; a second one would repeat it.
    saveWorkoutMutation.mutate(record, {
      onError: (error) => {
        if (workoutChangedElsewhere(error)) setConflictOpen(true);
      },
    });
  }

  if (isEditing) {
    const { startedAt = 0, editingFinishedAt } = activeWorkout ?? {};
    const wrongTime =
      !!editingFinishedAt &&
      sessionTimeProblem(startedAt, sessionMinutes(startedAt, editingFinishedAt)) !== null;
    return (
      <div className="workout-footer-actions">
        <button
          onClick={() => {
            if (activeWorkout && completedSets(activeWorkout.exercises) > 0)
              requestSave(handleSaveEdit);
            else handleSaveEdit();
          }}
          disabled={saveWorkoutMutation.isPending || wrongTime}
          className="workout-finish-btn btn-press"
          style={{ background: 'var(--accent-primary, #0284c7)' }}
        >
          <Save size={18} />
          {saveWorkoutMutation.isPending ? 'Guardando cambios…' : 'Guardar cambios'}
        </button>

        <button
          className="workout-secondary-btn btn-press"
          onClick={() => {
            // Nothing touched, nothing to lose.
            if (activeWorkout?.editingFrom === (activeWorkout && editSignature(activeWorkout)))
              cancelEditWorkout();
            else setCancelEditOpen(true);
          }}
        >
          <X size={16} />
          Cancelar edición
        </button>

        {incompleteReview}

        <AlertDialog open={cancelEditOpen} onOpenChange={setCancelEditOpen}>
          <AlertDialogContent className="card" style={DIALOG_STYLE}>
            <AlertDialogHeader>
              <AlertDialogTitle
                style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--text-primary)' }}
              >
                ¿Cancelar edición?
              </AlertDialogTitle>
              <AlertDialogDescription
                style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: '0.5rem' }}
              >
                Se perderán los cambios.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="btn btn-secondary">Seguir editando</AlertDialogCancel>
              <AlertDialogAction
                className="btn btn-danger btn-press"
                onClick={() => {
                  haptics.light();
                  cancelEditWorkout();
                }}
              >
                Salir sin guardar
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <AlertDialog open={conflictOpen} onOpenChange={setConflictOpen}>
          <AlertDialogContent className="card" style={DIALOG_STYLE}>
            <AlertDialogHeader>
              <AlertDialogTitle>Este entreno ha cambiado</AlertDialogTitle>
              <AlertDialogDescription>
                Se ha guardado otra versión desde otro dispositivo después de abrirlo aquí. Tus
                cambios siguen en pantalla: puedes guardarlos encima o salir y ver la otra versión.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="btn btn-secondary">Seguir aquí</AlertDialogCancel>
              <AlertDialogAction
                className="btn btn-secondary"
                onClick={() => {
                  void queryClient.invalidateQueries({ queryKey: ['workoutHistory'] });
                  void queryClient.invalidateQueries({ queryKey: ['recentWorkouts'] });
                  cancelEditWorkout();
                }}
              >
                Ver la otra
              </AlertDialogAction>
              <AlertDialogAction
                className="btn btn-primary"
                onClick={() => {
                  const { active, forgetEditingVersion } = useWorkoutStore.getState();
                  if (!active) return;
                  forgetEditingVersion();
                  handleSaveEdit();
                }}
              >
                Guardar la mía
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Empty sets warning */}
        <AlertDialog open={emptyOpen} onOpenChange={setEmptyOpen}>
          <AlertDialogContent className="card" style={DIALOG_STYLE}>
            <AlertDialogHeader>
              <AlertDialogTitle
                style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--text-primary)' }}
              >
                No hay series completadas
              </AlertDialogTitle>
              <AlertDialogDescription
                style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: '0.5rem' }}
              >
                Marca al menos una serie para guardar el entrenamiento.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="btn btn-primary">Entendido</AlertDialogCancel>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    );
  }

  return (
    <div className="workout-footer-actions">
      {hasExercises && (
        <>
          <button onClick={openFinish} className="workout-finish-btn btn-press">
            <Check size={20} />
            Terminar entrenamiento
          </button>
          {prescribed && (
            <p className="workout-plan-hint">Tu entrenador lo verá cuando termines la sesión.</p>
          )}
          <button
            className="workout-secondary-btn btn-press"
            onClick={() => setTemplateName(activeWorkout?.name ?? '')}
            disabled={saveTemplateMutation.isPending}
          >
            <Bookmark size={16} />
            Guardar como plantilla
          </button>
          <Dialog
            open={templateName !== null}
            onOpenChange={(open) => {
              if (!open) setTemplateName(null);
            }}
          >
            <DialogContent aria-describedby={undefined}>
              <DialogHeader>
                <DialogTitle>Guardar como plantilla</DialogTitle>
              </DialogHeader>
              <form
                className="grid gap-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  doSaveTemplate(templateName ?? '');
                }}
              >
                <input
                  className="form-input min-h-11"
                  aria-label="Nombre de la plantilla"
                  placeholder="Nombre"
                  maxLength={120}
                  value={templateName ?? ''}
                  onChange={(e) => setTemplateName(e.target.value)}
                />
                <button
                  type="submit"
                  className="btn btn-primary min-h-11"
                  disabled={!templateName?.trim()}
                >
                  Guardar
                </button>
              </form>
            </DialogContent>
          </Dialog>
        </>
      )}
      <button
        className="workout-secondary-btn danger btn-press"
        onClick={() => {
          haptics.warning();
          // Sin ejercicios no hay nada que perder: no se pregunta.
          if (hasExercises) setDiscardOpen(true);
          else discardWorkout();
        }}
      >
        <Trash2 size={16} />
        Descartar
      </button>

      <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <AlertDialogContent className="card" style={DIALOG_STYLE}>
          <AlertDialogHeader>
            <AlertDialogTitle
              style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--text-primary)' }}
            >
              ¿Descartar la sesión?
            </AlertDialogTitle>
            <AlertDialogDescription
              style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: '0.5rem' }}
            >
              Se perderán las series de esta sesión.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="btn btn-secondary">Seguir entrenando</AlertDialogCancel>
            <AlertDialogAction
              className="btn btn-danger btn-press"
              onClick={() => {
                haptics.warning();
                discardWorkout();
              }}
            >
              Descartar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={emptyOpen} onOpenChange={setEmptyOpen}>
        <AlertDialogContent className="card" style={DIALOG_STYLE}>
          <AlertDialogHeader>
            <AlertDialogTitle
              style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--text-primary)' }}
            >
              No hay series completadas
            </AlertDialogTitle>
            <AlertDialogDescription
              style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: '0.5rem' }}
            >
              Marca al menos una serie para guardar el entrenamiento.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="btn btn-primary">Entendido</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <WorkoutCelebrationModal
        open={finishOpen}
        onClose={(draft) => {
          setWorkoutDraft(draft);
          setFinishOpen(false);
        }}
        activeWorkout={finishingWorkout}
        onSave={(name, durationMin, notes, selectedStartedAt) => {
          // Kept in the session too: going back to do the sets left, or a failed save, must not lose them.
          setWorkoutDraft({ name, notes: notes ?? '' });
          requestSave(() => {
            setSaveError(null);
            const record = finishWorkout(name, durationMin * 60000, selectedStartedAt);
            if (!record) return;
            // Cleared notes must clear them: an empty string is a value, not "keep the old ones".
            if (notes !== undefined) record.notes = notes.trim();
            saveWorkoutMutation.mutate(record, {
              onSuccess: () => {
                setFinishOpen(false);
              },
              onError: (error) => {
                setSaveError(
                  workoutRefused(error)
                    ? `El servidor no ha aceptado el entrenamiento. ${refusal(error)}`
                    : 'No se ha podido guardar. Tu entrenamiento sigue en este dispositivo: inténtalo de nuevo.',
                );
              },
            });
          });
        }}
        isSaving={saveWorkoutMutation.isPending}
        saveError={saveError}
      />
      {incompleteReview}
    </div>
  );
}
