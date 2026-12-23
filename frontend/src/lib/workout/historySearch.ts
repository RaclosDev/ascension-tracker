import { formatNumber } from '../../utils/formatNumber';
import { normalizeString } from './format';
import type { CompletedWorkout, Exercise } from './types';

/** As many as the server takes. */
const MAX_IDS = 100;

/** The exercises done at some point whose name has every word of the text. */
export function exercisesNamed(
  text: string,
  catalog: Map<string, Exercise>,
  done: Set<string>,
): string[] {
  const words = normalizeString(text).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return [...catalog]
    .filter(([id, exercise]) => {
      if (!done.has(id)) return false;
      const name = normalizeString(exercise.name);
      return words.every((word) => name.includes(word));
    })
    .map(([id]) => id)
    .slice(0, MAX_IDS);
}

/** «120 kg × 5 · Sentadilla»: the heaviest set done of what was looked for. */
export function bestOf(
  workout: CompletedWorkout,
  exerciseIds: string[],
  catalog: Map<string, Exercise>,
): string | undefined {
  let best: { id: string; kg: number; reps: number } | undefined;
  for (const { exerciseId, sets } of workout.exercises) {
    if (!exerciseIds.includes(exerciseId)) continue;
    for (const set of sets) {
      const kg = Number(set.weight) || 0;
      const reps = Number(set.reps) || 0;
      if (!set.completed || !kg || !reps) continue;
      if (!best || kg > best.kg || (kg === best.kg && reps > best.reps))
        best = { id: exerciseId, kg, reps };
    }
  }
  const name = best && catalog.get(best.id)?.name;
  return best && name
    ? `${formatNumber(best.kg, 2)}\u00a0kg\u00a0×\u00a0${best.reps}\u00a0· ${name}`
    : undefined;
}

/** Around what was looked for in a note, when neither the name nor an exercise says why it is here. */
export function noteWith(workout: CompletedWorkout, text: string): string | undefined {
  const note = workout.notes?.normalize('NFC').replace(/\s+/g, ' ').trim();
  const looked = normalizeString(text);
  if (!note || normalizeString(workout.name).includes(looked)) return undefined;
  const at = normalizeString(note).indexOf(looked);
  if (at < 0) return undefined;
  // From the start of a word, close enough for the match to be in sight on one line.
  const from = at < 18 ? 0 : note.lastIndexOf(' ', at - 8) + 1;
  return `${from ? '…' : ''}${note.slice(from, from + 90)}`;
}
