import { setDone } from '@/lib/workout/format';
import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useExerciseMap } from '@/lib/workout/use-exercise-map';
import { useWorkoutStore } from '@/lib/workout/store';
import type { ActiveWorkout } from '@/lib/workout/types';
import '@/styles/workout-live.css';

interface Props {
  workout: ActiveWorkout;
  onClose: () => void;
  onReturn: () => void;
  onSave: () => void;
}

/** What is left undone, exercise by exercise, and one reason for all of it if there is one to give. */
export function IncompleteSetsDialog({ workout, onClose, onReturn, onSave }: Props) {
  const exercises = useExerciseMap();
  const pending = workout.exercises
    .map((row) => ({ row, sets: row.sets.filter((set) => !set.completed) }))
    .filter(({ sets }) => sets.length > 0);
  // The one they all share already; sets with reasons of their own keep them unless this is filled in.
  const given = new Set(pending.flatMap(({ sets }) => sets.map((set) => set.skipReason ?? '')));
  const [reason, setReason] = useState<string | null>(null);
  const shown = reason ?? (given.size === 1 ? [...given][0] : '');
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        className="flex flex-col"
        aria-describedby={undefined}
        // The reason is optional: opening must not bring the keyboard up over the list.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          (event.currentTarget as HTMLElement).focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>Quedan series sin completar</DialogTitle>
        </DialogHeader>
        <ul className="undone-list">
          {pending.map(({ row }) => (
            <li key={row.id}>
              <span>{exercises.get(row.exerciseId)?.name ?? 'Ejercicio eliminado'}</span>
              <strong>
                {row.sets.filter(setDone).length} de {row.sets.length}
              </strong>
            </li>
          ))}
        </ul>
        <label className="undone-reason">
          Motivo (opcional)
          <input
            className="form-input"
            maxLength={200}
            value={shown}
            onChange={(event) => setReason(event.target.value)}
          />
        </label>
        <DialogFooter className="shrink-0">
          <button type="button" className="btn btn-secondary" onClick={onReturn}>
            Volver
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              const { updateSet } = useWorkoutStore.getState();
              for (const { row, sets } of reason === null ? [] : pending)
                for (const set of sets) updateSet(row.id, set.id, { skipReason: reason!.trim() });
              onSave();
            }}
          >
            Guardar así
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
