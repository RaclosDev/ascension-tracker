import { withSuperset } from '@/lib/coach/superset';
import { Select } from '@/components/ui/select';
import { useEffect, useRef, useState } from 'react';
import { DragDropContext, Draggable, Droppable } from '@hello-pangea/dnd';
import { Copy, Dumbbell, MoreHorizontal, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import { apiErrorMessage } from '@/lib/coach/api';
import {
  MAX_EXERCISES_PER_DAY,
  useSaveProgram,
  type ProgramDay,
  type ProgramExercise,
} from '@/lib/coach/coachPrograms';
import { ExerciseRow } from '../editor/ExerciseRow';

/** The training of one day: every exercise on a line, with the details one click away. */
export function DaySession({
  label,
  date,
  weekday,
  day,
  lastDay,
  others,
  readOnly,
  wide,
  only = 'all',
  onSwapped,
  onShowAll,
  onSearch,
  onChange,
  onAdd,
  onRemove,
  onRepeat,
  onSendDay,
  onSendExercise,
  onRemoveExercise,
  onReorder,
}: {
  /** "Lunes 16/11" */
  label: string;
  /** "Lunes 7 de diciembre": heads the session when the panel has no title bar of its own. */
  date?: string;
  /** "lunes" */
  weekday: string;
  day?: ProgramDay;
  /** What the athlete had this same weekday the week before. */
  lastDay?: ProgramDay;
  others: { value: number; label: string; busy: boolean }[];
  readOnly: boolean;
  /** The session has the screen: exercises open set by set, beside what the athlete last did. */
  wide: boolean;
  /** Under the week grid the whole session is listed, unfolded where the coach is working; 'all' unfolds it entirely. */
  only?: number | 'all' | null;
  /** Another exercise takes that place: its row stays open. */
  onSwapped?: (index: number) => void;
  onShowAll?: (all: boolean) => void;
  /** Opens the session wide and takes the cursor to the exercise search. */
  onSearch: () => void;
  onChange: (change: (day: ProgramDay) => ProgramDay) => void;
  onAdd: () => void;
  onRemove: () => void;
  onRepeat: () => void;
  onSendDay: (to: number, move: boolean, clash: 'replace' | 'merge') => void;
  onSendExercise: (index: number, to: number, move: boolean) => void;
  onRemoveExercise: (index: number) => void;
  onReorder: (from: number, to: number) => void;
}) {
  const [menu, setMenu] = useState(false);
  const [sendTo, setSendTo] = useState(others[0].value);
  const [clash, setClash] = useState<'replace' | 'merge'>('merge');
  const saveTemplate = useSaveProgram();
  const list = useRef<HTMLOListElement | null>(null);
  const before = useRef(day?.exercises.length ?? 0);
  const count = day?.exercises.length ?? 0;
  const hasDay = !!day;
  const existed = useRef(hasDay);
  // A picked exercise is ready to be prescribed: the cursor lands on its first cell.
  useEffect(() => {
    // One more exercise is a pick; a whole session appearing (copied day or week) must not move the page.
    const grew = count === before.current + 1 && existed.current;
    before.current = count;
    existed.current = hasDay;
    if (grew && wide)
      list.current
        ?.querySelector<HTMLElement>(':scope > li:last-of-type [data-cell="0:0"]')
        ?.focus();
  }, [count, wide, hasDay]);

  if (!day)
    return (
      <div className="day-empty">
        <Dumbbell size={28} strokeWidth={1.5} aria-hidden />
        <p>{readOnly ? 'Sin sesión pautada' : `${weekday} sin sesión`}</p>
        {!readOnly && (
          <div className="day-empty-actions">
            <button
              type="button"
              className="btn btn-primary"
              aria-label={`Añadir sesión el ${weekday}`}
              onClick={() => {
                onAdd();
                onSearch();
              }}
            >
              <Plus size={16} aria-hidden /> Añadir sesión
            </button>
            {lastDay && (
              <button
                type="button"
                className="btn btn-secondary"
                aria-label={`Repetir «${lastDay.name || 'la sesión'}» de la semana pasada el ${weekday}`}
                onClick={onRepeat}
              >
                <Copy size={15} aria-hidden /> Repetir «{lastDay.name || 'la sesión'}»
              </button>
            )}
          </div>
        )}
      </div>
    );

  const sets = day.exercises.reduce((total, exercise) => total + exercise.sets, 0);
  const target = others.find((other) => other.value === sendTo);
  const full = count >= MAX_EXERCISES_PER_DAY;
  return (
    <div className="day-session">
      <div className="day-session-head">
        {date && (
          <span className="day-session-date" aria-hidden="true">
            {date}
          </span>
        )}
        <input
          className="day-session-name"
          aria-label={`Nombre del día (${label})`}
          placeholder="Nombre de la sesión"
          maxLength={120}
          value={day.name}
          onChange={(e) => onChange((current) => ({ ...current, name: e.target.value }))}
        />
        <small>
          {count} {count === 1 ? 'ejercicio' : 'ejercicios'} · {sets} series
        </small>
        {onShowAll && count > 1 && (
          <button
            type="button"
            className="day-session-all"
            aria-pressed={only === 'all'}
            onClick={() => onShowAll(only !== 'all')}
          >
            {only === 'all' ? 'Plegar' : 'Desplegar todos'}
          </button>
        )}
        <button
          type="button"
          className="set-icon"
          aria-label={`Opciones del ${weekday}`}
          aria-expanded={menu}
          title="Notas, mover, copiar o quitar la sesión"
          onClick={() => setMenu(!menu)}
        >
          <MoreHorizontal size={18} aria-hidden />
        </button>
      </div>
      {day.notes && !menu && (
        <p className="day-session-notes" title={day.notes}>
          {day.notes}
        </p>
      )}
      {menu && (
        <div className="day-menu">
          <label className="day-menu-wide">
            Notas del día
            <textarea
              className="form-input"
              rows={2}
              maxLength={2000}
              aria-label={`Notas del día (${label})`}
              value={day.notes ?? ''}
              onChange={(e) =>
                onChange((current) => ({ ...current, notes: e.target.value || null }))
              }
            />
          </label>
          <label>
            Enviar la sesión a
            <Select
              className="form-input"
              value={sendTo}
              onChange={(e) => setSendTo(Number(e.target.value))}
            >
              {others.map((other) => (
                <option key={other.value} value={other.value}>
                  {other.label}
                  {other.busy ? ' (con sesión)' : ''}
                </option>
              ))}
            </Select>
          </label>
          {target?.busy && (
            <label>
              Ese día ya tiene sesión
              <Select
                className="form-input"
                value={clash}
                onChange={(e) => setClash(e.target.value as 'replace' | 'merge')}
              >
                <option value="merge">Añadir estos ejercicios al final</option>
                <option value="replace">Sustituirla (se pierde la que hay)</option>
              </Select>
            </label>
          )}
          <div className="day-menu-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onSendDay(sendTo, false, clash)}
            >
              Copiar
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                onSendDay(sendTo, true, clash);
                setMenu(false);
              }}
            >
              Mover
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={saveTemplate.isPending || !count}
              onClick={() =>
                saveTemplate.mutate(
                  {
                    id: null,
                    name: day.name || label,
                    notes: null,
                    weeks: 1,
                    days: [{ ...structuredClone(day), week: 1, dayIndex: 1 }],
                    status: 'READY',
                  },
                  {
                    onSuccess: () => toast.success('Sesión guardada en la biblioteca'),
                    onError: (error) =>
                      toast.error(apiErrorMessage(error, 'No se pudo guardar la sesión')),
                  },
                )
              }
            >
              Guardar en la biblioteca
            </button>
            <button type="button" className="btn btn-secondary" onClick={onRemove}>
              Quitar sesión
            </button>
          </div>
        </div>
      )}
      <DragDropContext
        onDragEnd={({ source, destination }) => {
          if (destination && destination.index !== source.index)
            onReorder(source.index, destination.index);
        }}
      >
        <Droppable droppableId="day">
          {(zone) => (
            <ol
              ref={(node) => {
                zone.innerRef(node);
                list.current = node;
              }}
              {...zone.droppableProps}
              className="day-list"
            >
              {day.exercises.map((exercise: ProgramExercise, i) => (
                <Draggable
                  key={`${wide}-${i}-${exercise.exerciseId}`}
                  draggableId={`${i}:${exercise.exerciseId}`}
                  index={i}
                  isDragDisabled={readOnly}
                >
                  {(drag) => (
                    <ExerciseRow
                      compact
                      detail={wide}
                      expanded={only === 'all' || only === i}
                      onSwapped={() => onSwapped?.(i)}
                      drag={drag}
                      index={i}
                      exercise={exercise}
                      onChange={(next) =>
                        onChange((current) => ({
                          ...current,
                          exercises: current.exercises.map((e, j) => (j === i ? next : e)),
                        }))
                      }
                      day={day.exercises}
                      onSuperset={(partner) =>
                        onChange((current) => ({
                          ...current,
                          exercises: withSuperset(current.exercises, i, partner),
                        }))
                      }
                      onRemove={() => onRemoveExercise(i)}
                      send={{
                        days: others,
                        onSend: (to, move) => onSendExercise(i, to, move),
                      }}
                    />
                  )}
                </Draggable>
              ))}
              {zone.placeholder}
            </ol>
          )}
        </Droppable>
      </DragDropContext>
      {!count && !wide && (
        <p className="day-list-empty">Sesión vacía. Añade el primer ejercicio.</p>
      )}
      <button
        type="button"
        className="day-add"
        aria-label={`Añadir ejercicio el ${weekday}`}
        disabled={full}
        onClick={onSearch}
      >
        <Plus size={16} aria-hidden /> Añadir ejercicio
      </button>
    </div>
  );
}
