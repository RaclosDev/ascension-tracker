import { setsText } from '@/lib/workout/format';
import { useContext, useState, type DragEvent, type ReactNode } from 'react';
import { format, parseISO } from 'date-fns';
import { CalendarDays, Check, Plus } from 'lucide-react';
import type { CalendarWeek } from '@/lib/coach/calendar';
import { WEEKDAY_LABELS, type ProgramDay } from '@/lib/coach/coachPrograms';
import { doseText, gridText, protocolText, withKilos } from '@/lib/coach/prescription';
import { AthleteMaxes } from '../editor/prescribing';
import { weekRange, type DropProps } from './AthleteCalendar';
import { AvoidedMark } from '../editor/AvoidedMark';

/**
 * The whole week on one screen, the way a coach reads a spreadsheet: a column per day and a line
 * per exercise. A line opens that exercise set by set; days without a session stay narrow.
 */
const EXERCISE_DRAG = 'application/x-ascension-exercise';

/**
 * What travels with the pointer: a small card with the exercise, instead of the browser's
 * washed-out copy of the whole row.
 */
function carry(e: DragEvent, name: string, dose: string) {
  const card = document.createElement('div');
  card.className = 'wg-carry';
  const title = document.createElement('b');
  title.textContent = name;
  const detail = document.createElement('span');
  detail.textContent = dose;
  card.append(title, detail);
  document.body.append(card);
  e.dataTransfer.setDragImage(card, 16, 18);
  // The browser copies it on this tick; it has no business staying in the page.
  setTimeout(() => card.remove(), 0);
}

export function WeekGrid({
  week,
  sessionOf,
  selected,
  openExercise,
  onOpenDay,
  onOpenExercise,
  onAddExercise,
  onAddSession,
  onMoveExercise,
  onMonth,
  drop,
  dragType = '',
  editable = false,
  footer,
}: {
  week: CalendarWeek;
  /** The draft's session for a weekday (1 = Monday): what is on screen, saved or not. */
  sessionOf: (dayIndex: number) => ProgramDay | undefined;
  selected: number | null;
  /** The exercise open below, by its place in the selected day. */
  openExercise: number | null;
  onOpenDay: (dayIndex: number) => void;
  onOpenExercise: (dayIndex: number, index: number) => void;
  onAddExercise: (dayIndex: number) => void;
  onAddSession: (dayIndex: number) => void;
  /** An exercise dragged to another place: `at` is where it lands in the target day (end if omitted). */
  onMoveExercise?: (fromDay: number, index: number, toDay: number, at?: number) => void;
  /** Back to the month calendar. */
  onMonth?: () => void;
  drop?: (dayIndex: number) => DropProps;
  dragType?: string;
  editable?: boolean;
  /** The week's load, at the foot of the grid. */
  footer?: ReactNode;
}) {
  // The athlete's maxes, so a percentage of the TM reads in barbell kilos on the card too.
  const maxes = useContext(AthleteMaxes);
  const blank = week.days.every((day) => !sessionOf(day.dayIndex));
  // Dragging one exercise: where it would land, to draw the line there.
  const [target, setTarget] = useState<{ day: number; at: number | null } | null>(null);
  const [lifted, setLifted] = useState<{ day: number; index: number } | null>(null);
  const canMove = editable && !!onMoveExercise;
  const carried = (e: DragEvent) => e.dataTransfer.types.includes(EXERCISE_DRAG);
  const land = (e: DragEvent, toDay: number, at?: number) => {
    const data = e.dataTransfer.getData(EXERCISE_DRAG);
    setTarget(null);
    setLifted(null);
    if (!data) return;
    e.preventDefault();
    e.stopPropagation();
    const from = JSON.parse(data) as { day: number; index: number };
    // Leaving its own day first shifts everything after it one place up.
    const place = at != null && from.day === toDay && from.index < at ? at - 1 : (at ?? undefined);
    if (from.day === toDay && (place ?? Infinity) === from.index) return;
    onMoveExercise?.(from.day, from.index, toDay, place);
  };
  /** The day's own drop (sessions, library) stays; an exercise dropped on the column goes to its end. */
  const columnDrop = (dayIndex: number, own?: DropProps): Partial<DropProps> => ({
    ...own,
    onDragOver: (e) => {
      if (!canMove || !carried(e)) return own?.onDragOver(e);
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      setTarget((now) => (now?.day === dayIndex ? now : { day: dayIndex, at: null }));
    },
    onDragLeave: (e) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setTarget(null);
      own?.onDragLeave(e);
    },
    onDrop: (e) => (canMove && carried(e) ? land(e, dayIndex) : own?.onDrop(e)),
  });
  return (
    <nav className="wg" aria-label={`Semana del ${weekRange(week.weekStart)}`}>
      <ol className="wg-days">
        {week.days.map((day) => {
          const session = sessionOf(day.dayIndex);
          const weekday = WEEKDAY_LABELS[day.dayIndex - 1];
          const date = format(parseISO(day.date), 'd');
          const sets = session?.exercises.reduce((total, e) => total + e.sets, 0) ?? 0;
          return (
            <li
              key={day.date}
              className="wg-day"
              data-rest={session ? undefined : ''}
              data-selected={selected === day.dayIndex ? '' : undefined}
              data-today={day.today ? '' : undefined}
              draggable={(editable && !!session) || undefined}
              onDragStart={
                editable && session
                  ? (e) => {
                      e.dataTransfer.setData(
                        dragType,
                        JSON.stringify({ kind: 'move', dayIndex: day.dayIndex }),
                      );
                      e.dataTransfer.effectAllowed = 'copyMove';
                    }
                  : undefined
              }
              {...columnDrop(day.dayIndex, drop?.(day.dayIndex))}
              data-exercise-drop={
                target?.day === day.dayIndex && target.at == null ? '' : undefined
              }
            >
              {session ? (
                <>
                  <button
                    type="button"
                    className="wg-head"
                    aria-current={selected === day.dayIndex ? 'true' : undefined}
                    aria-label={`${weekday} ${date}, ${session.name || 'Sesión'}, ${session.exercises.length} ${session.exercises.length === 1 ? 'ejercicio' : 'ejercicios'}, ${sets} ${sets === 1 ? 'serie' : 'series'}`}
                    onClick={() => onOpenDay(day.dayIndex)}
                  >
                    <span className="wg-date">
                      {weekday.slice(0, 3)} <b>{date}</b>
                      {day.workouts.length > 0 && (
                        <Check size={13} aria-label="Entreno registrado" />
                      )}
                      <small>{setsText(sets)}</small>
                    </span>
                    <strong className="wg-title">{session.name || 'Sesión'}</strong>
                  </button>
                  <ul className="wg-list">
                    {session.exercises.map((exercise, i) => (
                      <li key={`${i}-${exercise.exerciseId}`}>
                        <button
                          type="button"
                          className="wg-line"
                          draggable={canMove || undefined}
                          data-drop-line={
                            target?.day === day.dayIndex
                              ? target.at === i
                                ? 'before'
                                : target.at === i + 1 && i === session.exercises.length - 1
                                  ? 'after'
                                  : undefined
                              : undefined
                          }
                          onDragStart={
                            canMove
                              ? (e) => {
                                  // The column is draggable too: this one carries only the exercise.
                                  e.stopPropagation();
                                  e.dataTransfer.setData(
                                    EXERCISE_DRAG,
                                    JSON.stringify({ day: day.dayIndex, index: i }),
                                  );
                                  e.dataTransfer.effectAllowed = 'move';
                                  carry(
                                    e,
                                    exercise.exerciseName || exercise.exerciseId,
                                    doseText(exercise),
                                  );
                                  // After the browser has taken its picture, the row left behind fades.
                                  requestAnimationFrame(() =>
                                    setLifted({ day: day.dayIndex, index: i }),
                                  );
                                }
                              : undefined
                          }
                          data-lifted={
                            lifted?.day === day.dayIndex && lifted.index === i ? '' : undefined
                          }
                          onDragEnd={() => {
                            setTarget(null);
                            setLifted(null);
                          }}
                          onDragOver={
                            canMove
                              ? (e) => {
                                  if (!carried(e)) return;
                                  e.preventDefault();
                                  e.stopPropagation();
                                  e.dataTransfer.dropEffect = 'move';
                                  const box = e.currentTarget.getBoundingClientRect();
                                  const at = e.clientY > box.top + box.height / 2 ? i + 1 : i;
                                  setTarget((now) =>
                                    now?.day === day.dayIndex && now.at === at
                                      ? now
                                      : { day: day.dayIndex, at },
                                  );
                                }
                              : undefined
                          }
                          onDrop={
                            canMove
                              ? (e) => {
                                  if (!carried(e)) return;
                                  const box = e.currentTarget.getBoundingClientRect();
                                  land(
                                    e,
                                    day.dayIndex,
                                    e.clientY > box.top + box.height / 2 ? i + 1 : i,
                                  );
                                }
                              : undefined
                          }
                          aria-current={
                            selected === day.dayIndex && openExercise === i ? 'true' : undefined
                          }
                          title={[exercise.exerciseName, protocolText(exercise)]
                            .filter(Boolean)
                            .join(' · ')}
                          onClick={() => onOpenExercise(day.dayIndex, i)}
                        >
                          <b>
                            <AvoidedMark exerciseId={exercise.exerciseId} />
                            {exercise.exerciseName || exercise.exerciseId}
                          </b>
                          <span>
                            {gridText(withKilos(exercise, maxes))}
                            {exercise.supersetGroup != null && ' · superserie'}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  {editable && (
                    <button
                      type="button"
                      className="wg-add"
                      aria-label={`Añadir ejercicio el ${weekday.toLowerCase()}`}
                      onClick={() => onAddExercise(day.dayIndex)}
                    >
                      <Plus size={14} aria-hidden /> Ejercicio
                    </button>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  className="wg-rest"
                  disabled={!editable}
                  aria-label={`${weekday} ${date}, ${blank ? 'sin preparar' : 'descanso'}. Añadir sesión`}
                  title="Añadir sesión"
                  onClick={() => onAddSession(day.dayIndex)}
                >
                  <span className="wg-date">
                    {weekday.slice(0, 3)} <b>{date}</b>
                  </span>
                  <span className="wg-title" data-rest="">
                    {blank ? '—' : 'Descanso'}
                  </span>
                  {editable && <Plus size={16} aria-hidden />}
                </button>
              )}
            </li>
          );
        })}
      </ol>
      {footer && <div className="wg-foot">{footer}</div>}
      {onMonth && (
        <button type="button" className="wg-month" onClick={onMonth}>
          <CalendarDays size={14} aria-hidden /> Ver el mes
        </button>
      )}
    </nav>
  );
}
