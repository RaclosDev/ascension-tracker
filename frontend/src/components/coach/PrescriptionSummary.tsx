import type { ProgramExercise } from '@/lib/coach/coachPrograms';
import { restLabel } from '@/lib/coach/today';
import { gridText, protocolText, withKilos } from '@/lib/coach/prescription';

/** The dose as the athlete reads it, plus the notes the coach left on individual sets. */
export function PrescriptionSummary({ exercise }: { exercise: ProgramExercise }) {
  const notes = (exercise.prescription?.sets ?? [])
    .map((set, i) => ({ set: i + 1, text: set.notes }))
    .filter((note) => note.text);
  // A top set with its back-offs reads as the coach writes it, each part with its kilos:
  // «1 × 4 top 165 + 2 × 4 back-off 147,5 kg · RPE 6», not a sentence of percentages.
  const sets = exercise.prescription?.sets ?? [];
  const mixed = sets.length > 1 && sets.some((set) => set.kind !== sets[0].kind);
  const short = mixed ? gridText(withKilos(exercise, {})) : null;
  const dose =
    short && short.includes(' kg') && !short.includes('%') ? short : protocolText(exercise);
  return (
    <span>
      {[dose, exercise.restSeconds != null && `descanso ${restLabel(exercise.restSeconds)}`]
        .filter(Boolean)
        .join(' · ')}
      {notes.map((note) => (
        <span key={note.set} className="block text-sm">
          Serie {note.set}: {note.text}
        </span>
      ))}
    </span>
  );
}
