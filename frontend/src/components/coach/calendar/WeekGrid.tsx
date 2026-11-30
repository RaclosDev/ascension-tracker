import type { ReactNode } from 'react';
import { format, parseISO } from 'date-fns';
import { CalendarDays, Check, Plus } from 'lucide-react';
import type { CalendarWeek } from '@/lib/coach/calendar';
import { WEEKDAY_LABELS, type ProgramDay } from '@/lib/coach/coachPrograms';
import { protocolText } from '@/lib/coach/prescription';
import { weekRange, type DropProps } from './AthleteCalendar';

/**
 * The whole week on one screen, the way a coach reads a spreadsheet: a column per day and a line
 * per exercise. A line opens that exercise set by set; days without a session stay narrow.
 */
export function WeekGrid({
  week,
  sessionOf,
  selected,
  openExercise,
  onOpenDay,
  onOpenExercise,
  onAddExercise,
  onAddSession,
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
  /** Back to the month calendar. */
  onMonth?: () => void;
  drop?: (dayIndex: number) => DropProps;
  dragType?: string;
  editable?: boolean;
  /** The week's load, at the foot of the grid. */
  footer?: ReactNode;
}) {
  const blank = week.days.every((day) => !sessionOf(day.dayIndex));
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
              {...drop?.(day.dayIndex)}
            >
              {session ? (
                <>
                  <button
                    type="button"
                    className="wg-head"
                    aria-current={selected === day.dayIndex ? 'true' : undefined}
                    aria-label={`${weekday} ${date}, ${session.name || 'Sesión'}, ${session.exercises.length} ejercicios, ${sets} series`}
                    onClick={() => onOpenDay(day.dayIndex)}
                  >
                    <span className="wg-date">
                      {weekday.slice(0, 3)} <b>{date}</b>
                      {day.workouts.length > 0 && (
                        <Check size={13} aria-label="Entreno registrado" />
                      )}
                      <small>{sets} series</small>
                    </span>
                    <strong className="wg-title">{session.name || 'Sesión'}</strong>
                  </button>
                  <ul className="wg-list">
                    {session.exercises.map((exercise, i) => (
                      <li key={`${i}-${exercise.exerciseId}`}>
                        <button
                          type="button"
                          className="wg-line"
                          aria-current={
                            selected === day.dayIndex && openExercise === i ? 'true' : undefined
                          }
                          title={[exercise.exerciseName, protocolText(exercise)]
                            .filter(Boolean)
                            .join(' · ')}
                          onClick={() => onOpenExercise(day.dayIndex, i)}
                        >
                          <b>{exercise.exerciseName || exercise.exerciseId}</b>
                          <span>{protocolText(exercise, true) || 'Sin pautar'}</span>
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
                    {blank ? 'Sin preparar' : 'Descanso'}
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
