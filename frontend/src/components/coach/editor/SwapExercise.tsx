import { useContext, useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import type { ProgramExercise } from '@/lib/coach/coachPrograms';
import { sessionsWith, swapEverywhere, swapped } from '@/lib/coach/swapExercise';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { undoToast } from '../undoToast';
import { ExerciseSearch } from './ExerciseSearch';
import { EditedProgram } from './prescribing';

/** Another exercise in this one's place, here or in every session that has it, with the same work. */
export function SwapExercise({
  exercise,
  onChange,
}: {
  exercise: ProgramExercise;
  onChange: (next: ProgramExercise) => void;
}) {
  const edited = useContext(EditedProgram);
  const [open, setOpen] = useState(false);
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
        <DialogContent className="max-w-xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Cambiar {name}</DialogTitle>
            <DialogDescription>
              Las series, las repeticiones y el descanso se quedan; los kilos, no.
            </DialogDescription>
          </DialogHeader>
          {edited && sessions > 1 && (
            <SegmentedControl
              value={everywhere ? 'all' : 'here'}
              onChange={(value) => setEverywhere(value === 'all')}
              options={[
                { value: 'here', label: 'Solo aquí' },
                { value: 'all', label: `En las ${sessions} sesiones` },
              ]}
            />
          )}
          <ExerciseSearch
            autoFocus
            purpose={`cambiar ${name}`}
            onPick={(to) => {
              setOpen(false);
              if (to.id === exercise.exerciseId) return;
              if (!everywhere || !edited) return onChange(swapped(exercise, to));
              const { program, undo } = swapEverywhere(edited.program, exercise, to);
              edited.change(() => program);
              undoToast(`Cambiado en ${sessions} sesiones`, () => edited.change(undo));
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
