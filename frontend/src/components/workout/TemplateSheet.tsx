import { useRef, useState } from 'react';
import { PencilLine, Play, Plus, Trash2, X } from 'lucide-react';
import { Select } from '@/components/ui/select';
import { ExerciseActionsMenu } from '@/components/workout/ExerciseActionsMenu';
import { ExercisePicker, type PickedExercise } from '@/components/workout/exercise-picker';
import { ExerciseThumb } from '@/components/workout/ExerciseThumbs';
import { useSheetDismiss } from '@/hooks/use-sheet-dismiss';
import { useSaveTemplate } from '@/lib/workout/api';
import { confirmAction } from '@/lib/confirmation';
import { formatVariant } from '@/lib/workout/format';
import { defaultSets, MUSCLE_LABEL, type Template } from '@/lib/workout/types';
import {
  freshGroups,
  groupNumbers,
  isJoined,
  joinNext,
  moveRow,
  removeRow,
  split,
  supersetActions,
} from '@/lib/workout/supersetGroups';
import { serverExerciseIds } from '@/lib/workout/outbox';
import { useExerciseMap } from '@/lib/workout/use-exercise-map';
import '@/styles/workout-sheets.css';

interface Props {
  /** Without one, it is a new template. */
  template?: Template;
  onClose: () => void;
  onStart: (template: Template) => void;
  onDelete: (template: Template) => void;
}

type Row = PickedExercise & { key: string; sets: number; supersetId?: string };

const row = (exercise: PickedExercise & { sets?: number | null }): Row => ({
  ...exercise,
  sets: exercise.sets ?? defaultSets(exercise.exerciseId),
  key: crypto.randomUUID(),
});
const rowsOf = (template?: Template): Row[] => {
  const turns = freshGroups();
  return (template?.exercises ?? []).map(({ supersetGroup, ...exercise }) => ({
    ...row(exercise),
    ...turns(supersetGroup),
  }));
};

/** A template open: what it has inside, ready to start or to change without starting anything. */
export function TemplateSheet({ template, onClose, onStart, onDelete }: Props) {
  const exercises = useExerciseMap();
  // One made offline changes its id when the server takes it, also with the template open.
  const exerciseOf = (id: string) =>
    exercises.get(id) ?? exercises.get(serverExerciseIds.get(id) ?? '');
  const save = useSaveTemplate();
  const [name, setName] = useState(template?.name ?? '');
  const [rows, setRows] = useState<Row[]>(() => rowsOf(template));
  // The picker adds to the end, or puts another exercise in the row being changed.
  const [picking, setPicking] = useState<'add' | string | null>(template ? null : 'add');
  const [dirty, setDirty] = useState(false);

  const change = (next: (rows: Row[]) => Row[]) => {
    setDirty(true);
    setRows(next);
  };
  const close = async () => {
    if (
      dirty &&
      rows.length > 0 &&
      !(await confirmAction({
        title: '¿Salir sin guardar?',
        description: 'Los cambios de la plantilla se pierden.',
        confirmLabel: 'Salir',
        destructive: true,
      }))
    )
      return;
    onClose();
  };
  useSheetDismiss(() => void close(), picking === null);

  // Left unnamed, it is called after what it trains: «Pecho y tríceps».
  const muscles = rows
    .map(({ exerciseId }) => exerciseOf(exerciseId)?.muscle)
    .filter((muscle) => !!muscle) // One already deleted has none.
    .map((muscle) => MUSCLE_LABEL[muscle]);
  const suggested =
    [...new Set(muscles)]
      .slice(0, 2)
      .map((label, i) => (i ? label.toLowerCase() : label))
      .join(' y ') || 'Nueva plantilla';
  const current = (): Template => {
    const groups = groupNumbers(rows);
    return {
      id: template?.id ?? crypto.randomUUID(),
      name: name.trim() || suggested,
      exercises: rows.map(({ exerciseId, variant, sets }, i) => ({
        exerciseId,
        variant,
        sets,
        supersetGroup: groups[i],
      })),
    };
  };
  const sending = useRef(false);
  const store = () => {
    // Closed once it is stored: if it fails, what was changed is still here to send again.
    // The ref and not `isPending`: two quick taps come before that is known.
    if (sending.current) return;
    sending.current = true;
    save.mutate(
      { ...current(), existing: !!template },
      { onSuccess: onClose, onSettled: () => (sending.current = false) },
    );
  };

  return (
    <>
      <div className="workout-sheet-overlay" aria-hidden="true" onClick={() => void close()} />
      <div
        className="workout-sheet picker-sheet tpl-sheet"
        role="dialog"
        aria-label={template ? template.name : 'Nueva plantilla'}
      >
        <header className="workout-sheet-header">
          <input
            className="tpl-name"
            value={name}
            maxLength={120}
            enterKeyHint="done"
            autoCapitalize="sentences"
            placeholder={suggested}
            aria-label="Nombre de la plantilla"
            onChange={(event) => {
              setDirty(true);
              setName(event.target.value);
            }}
            onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
          />
          <PencilLine className="sheet-name-pen" size={16} aria-hidden="true" />
          {template && (
            <button
              type="button"
              className="workout-sheet-close"
              aria-label={`Eliminar la plantilla ${template.name}`}
              onClick={() => onDelete(template)}
            >
              <Trash2 size={18} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            className="workout-sheet-close"
            aria-label="Cerrar"
            onClick={() => void close()}
          >
            <X size={22} />
          </button>
        </header>

        <div className="workout-sheet-body">
          <ol className="tpl-rows">
            {rows.map((item, index) => {
              const exercise = exerciseOf(item.exerciseId);
              const variant = formatVariant(item.variant).replace(/[()]/g, '');
              return (
                <li key={item.key} data-joined={isJoined(rows, index) || undefined}>
                  <ExerciseThumb src={exercise?.gifUrl} />
                  <span className="tpl-row-main">
                    <strong>{exercise?.name ?? 'Ejercicio eliminado'}</strong>
                    <small>
                      {[exercise && MUSCLE_LABEL[exercise.muscle], variant]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  </span>
                  <Select
                    className="tpl-sets"
                    aria-label={`Series de ${exercise?.name ?? 'este ejercicio'}`}
                    value={item.sets}
                    onChange={(event) => {
                      const sets = Number(event.target.value);
                      change((list) => list.map((x) => (x.key === item.key ? { ...x, sets } : x)));
                    }}
                  >
                    {[...new Set([...Array.from({ length: 10 }, (_, n) => n + 1), item.sets])]
                      .sort((a, b) => a - b)
                      .map((n) => (
                        <option key={n} value={n}>
                          {n}×
                        </option>
                      ))}
                  </Select>
                  <ExerciseActionsMenu
                    index={index}
                    total={rows.length}
                    onSwap={() => setPicking(item.key)}
                    onMove={(delta) => change((list) => moveRow(list, index, delta))}
                    superset={supersetActions(rows, index)}
                    onSuperset={(action) =>
                      change((list) => (action === 'join' ? joinNext : split)(list, index))
                    }
                    onRemove={() =>
                      change((list) =>
                        removeRow(
                          list,
                          list.findIndex((x) => x.key === item.key),
                        ),
                      )
                    }
                  />
                </li>
              );
            })}
          </ol>
          <button type="button" className="tpl-add" onClick={() => setPicking('add')}>
            <Plus size={18} aria-hidden="true" /> Añadir ejercicio
          </button>
        </div>

        <footer className="tpl-foot">
          {template && !dirty ? (
            <button
              type="button"
              className="btn btn-primary"
              disabled={rows.length === 0}
              onClick={() => onStart(template)}
            >
              <Play size={16} fill="currentColor" aria-hidden="true" /> Empezar
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              disabled={rows.length === 0 || save.isPending}
              onClick={store}
            >
              {save.isPending ? 'Guardando…' : 'Guardar plantilla'}
            </button>
          )}
        </footer>
      </div>

      {picking !== null && (
        <ExercisePicker
          title={picking === 'add' ? undefined : 'Cambiar ejercicio'}
          inUse={rows}
          onClose={() => setPicking(null)}
          onUnpick={(added) => change((list) => list.filter((x) => x.key !== added.key))}
          onPick={(exercise) => {
            if (picking === 'add') change((list) => [...list, row(exercise)]);
            else {
              change((list) =>
                list.map((x) =>
                  x.key === picking
                    ? { ...row(exercise), sets: x.sets, supersetId: x.supersetId }
                    : x,
                ),
              );
              setPicking(null);
            }
          }}
        />
      )}
    </>
  );
}
