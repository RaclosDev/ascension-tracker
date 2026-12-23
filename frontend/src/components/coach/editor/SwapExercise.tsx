import { useContext, useRef, useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import toast from 'react-hot-toast';
import type { ProgramExercise } from '@/lib/coach/coachPrograms';
import { sessionsWith, swapIn, swapped } from '@/lib/coach/swapExercise';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { doseUnit } from '@/lib/workout/hold';
import { ExerciseSearch } from './ExerciseSearch';
import { EditedProgram } from './prescribing';

/** Another exercise in this one's place, here or in every session that has it, with the same work. */
export function SwapExercise({
  exercise,
  onChange,
  onSwapped,
}: {
  exercise: ProgramExercise;
  onChange: (next: ProgramExercise) => void;
  onSwapped?: () => void;
}) {
  const edited = useContext(EditedProgram);
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDivElement>(null);
  const [everywhere, setEverywhere] = useState(false);
  const name = exercise.exerciseName || exercise.exerciseId;
  const sessions = edited ? sessionsWith(edited.program, exercise) : 1;
  return (
    <>
      <button
        type="button"
        className="btn btn-secondary set-swap"
        onClick={() => {
          setEverywhere(false);
          setOpen(true);
        }}
      >
        <ArrowLeftRight size={16} aria-hidden /> Cambiar ejercicio
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent ref={dialog} className="max-w-xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Cambiar {name}</DialogTitle>
            <DialogDescription>
              Las series, las repeticiones y el descanso se quedan; los kilos, no.
            </DialogDescription>
          </DialogHeader>
          {edited && sessions > 1 && (
            <SegmentedControl
              value={everywhere ? 'all' : 'here'}
              onChange={(value) => {
                setEverywhere(value === 'all');
                // Back to the search: the next thing is to type the other exercise.
                dialog.current?.querySelector<HTMLInputElement>('input[type=search]')?.focus();
              }}
              options={[
                { value: 'here', label: 'Solo aquí' },
                { value: 'all', label: `En las ${sessions} sesiones` },
              ]}
            />
          )}
          <ExerciseSearch
            autoFocus
            swaps
            purpose={`cambiar ${name}`}
            onPick={(to) => {
              setOpen(false);
              if (to.id === exercise.exerciseId) return;
              onSwapped?.();
              if (!edited) return onChange(swapped(exercise, to));
              const { program, undo } = swapIn(edited.program, exercise, to, everywhere);
              edited.change(() => program);
              const where = everywhere ? `en ${sessions} sesiones` : `por ${to.name}`;
              const redose = doseUnit(exercise) !== doseUnit(swapped(exercise, to));
              edited.undoToast(`Cambiado ${where}${redose ? '. Revisa las series' : ''}`, () =>
                edited.change((now) => {
                  const back = undo(now);
                  if (back.left)
                    toast(
                      back.left === 1
                        ? 'Uno ya estaba editado y se ha quedado como está'
                        : `${back.left} ya estaban editados y se han quedado como están`,
                    );
                  return back.program;
                }),
              );
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
