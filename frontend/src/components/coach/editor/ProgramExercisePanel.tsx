import '../../../styles/coach-calendar.css';
import { doseUnit } from '@/lib/workout/hold';
import { useMemo } from 'react';
import { Check, Dumbbell, Plus } from 'lucide-react';
import {
  useExerciseUsage,
  type ExerciseUse,
  type Program,
  type ProgramDay,
  type ProgramExercise,
} from '@/lib/coach/coachPrograms';
import { useCustomExercises } from '@/lib/workout/api';
import { getExerciseMap, useExerciseCatalog } from '@/lib/workout/exercises';
import type { Exercise } from '@/lib/workout/types';
import { Select } from '@/components/ui/select';
import { ExerciseSearch } from './ExerciseSearch';
import { exerciseThumb } from '@/lib/workout/exerciseThumb';

const SHOWN = 10;

export const PROGRAM_DRAG_TYPE = 'application/x-ascension-program-exercise';

interface Use {
  id: string;
  name: string;
  /** Times prescribed across the programs read. */
  times: number;
  /** The most recent prescription, to show what it usually looks like. */
  sample: Pick<ProgramExercise, 'sets' | 'repsMin' | 'repsMax' | 'exerciseId' | 'exerciseName'>;
}

const prescription = (e: Use['sample']) => {
  const reps =
    e.repsMin == null
      ? ''
      : e.repsMax && e.repsMax !== e.repsMin
        ? `${e.repsMin}-${e.repsMax}`
        : `${e.repsMin}`;
  const unit = doseUnit(e);
  return reps ? `${e.sets}×${reps}${unit && ` ${unit}`}` : `${e.sets} series`;
};

/**
 * Counts every exercise prescribed in the program open, as it is on screen, and adds the server's count of
 * the coach's other recent programs; most used first.
 */
function ranking(current: Program, library: ExerciseUse[]): Use[] {
  const uses = new Map<string, Use>();
  for (const day of current.days)
    for (const exercise of day.exercises) {
      const use = uses.get(exercise.exerciseId);
      if (use) use.times += 1;
      else
        uses.set(exercise.exerciseId, {
          id: exercise.exerciseId,
          name: exercise.exerciseName ?? exercise.exerciseId,
          times: 1,
          sample: exercise,
        });
    }
  for (const item of library) {
    const use = uses.get(item.exerciseId);
    if (use) use.times += item.times;
    else
      uses.set(item.exerciseId, {
        id: item.exerciseId,
        name: item.exerciseName ?? item.exerciseId,
        times: item.times,
        sample: item,
      });
  }
  return [...uses.values()].sort((a, b) => b.times - a.times || a.name.localeCompare(b.name, 'es'));
}

/**
 * The exercises this coach prescribes most in the library. The server ranks their most recently edited
 * programs in one request; the program open is counted here, so unsaved edits count too.
 */
function useCoachExerciseRanking(current: Program) {
  const { data: library } = useExerciseUsage(current.id);
  return useMemo(() => ranking(current, Array.isArray(library) ? library : []), [current, library]);
}

export interface PanelTarget {
  days: ProgramDay[];
  labels: string[];
  /** Day of the week the panel adds to. */
  dayIndex: number | null;
  onTarget: (dayIndex: number) => void;
  /** Only one session to add to: nothing to choose. */
  single?: boolean;
}

/** Side panel of the program editor: search, and the exercises the coach uses most, to click or drag onto a day. */
export function ProgramExercisePanel({
  program,
  target,
  disabled,
  onAdd,
}: {
  program: Program;
  target: PanelTarget;
  disabled: boolean;
  onAdd: (exercise: Pick<Exercise, 'id' | 'name'>) => void;
}) {
  const ranked = useCoachExerciseRanking(program);
  const { data: catalog } = useExerciseCatalog();
  const { data: mine } = useCustomExercises();
  const names = useMemo(() => getExerciseMap(mine ?? [], catalog), [mine, catalog]);
  const day = target.days.find((d) => d.dayIndex === target.dayIndex);
  const current = day?.exercises.map((e) => e.exerciseId) ?? [];
  const shown = ranked.slice(0, SHOWN);

  return (
    <aside className="ex-panel program-ex-panel" aria-label="Ejercicios para el bloque">
      <h3 className="sr-only">Añadir ejercicios</h3>
      <label className="program-ex-target" hidden={target.single || target.days.length === 0}>
        <span>Añadir a</span>
        <Select
          aria-label="Día al que se añaden los ejercicios"
          value={target.dayIndex ?? ''}
          disabled={disabled}
          onChange={(e) => target.onTarget(Number(e.target.value))}
        >
          {target.days.map((d) => (
            <option key={d.dayIndex} value={d.dayIndex}>
              {target.labels[d.dayIndex - 1]} · {d.name || 'Sesión sin nombre'}
            </option>
          ))}
        </Select>
      </label>
      {target.days.length === 0 && (
        <p className="ex-none">
          Pulsa un ejercicio para empezar por el lunes, o arrástralo al día que quieras.
        </p>
      )}
      <fieldset disabled={disabled} className="ex-search">
        <ExerciseSearch
          limit={5}
          dragType={PROGRAM_DRAG_TYPE}
          onPick={(exercise) => !disabled && onAdd(exercise)}
          shownAside={shown.map((use) => use.id)}
        />
      </fieldset>
      {shown.length > 0 ? (
        <section className="ex-group" aria-label="Los que más usas en tus bloques">
          <h4>Los que más usas en tus bloques</h4>
          <ul>
            {shown.map((use) => {
              const info = names.get(use.id);
              const name = info?.name ?? use.name;
              const added = current.includes(use.id);
              return (
                <li key={use.id}>
                  <button
                    type="button"
                    className="ex-item"
                    disabled={disabled}
                    draggable={!disabled}
                    data-added={added ? '' : undefined}
                    aria-label={`Añadir ${name}`}
                    title="Clic para añadirlo al día elegido, o arrástralo a cualquier día"
                    onDragStart={(e) => {
                      e.dataTransfer.setData(
                        PROGRAM_DRAG_TYPE,
                        JSON.stringify({ kind: 'exercise', id: use.id, name }),
                      );
                      e.dataTransfer.effectAllowed = 'copy';
                    }}
                    onClick={() => !disabled && onAdd({ id: use.id, name })}
                  >
                    <span className="exs-thumb" aria-hidden="true">
                      {info?.gifUrl ? (
                        <img src={exerciseThumb(info.gifUrl)} alt="" loading="lazy" />
                      ) : (
                        <Dumbbell size={15} />
                      )}
                    </span>
                    <span className="ex-item-text">
                      <strong>{name}</strong>
                      <small>
                        {prescription(use.sample)} · {use.times} {use.times === 1 ? 'vez' : 'veces'}
                      </small>
                    </span>
                    {added ? <Check size={15} aria-hidden /> : <Plus size={15} aria-hidden />}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : (
        <p className="ex-none">
          Cuando tengas ejercicios en tus programas verás aquí los que más usas, para añadirlos con
          un clic.
        </p>
      )}
    </aside>
  );
}
