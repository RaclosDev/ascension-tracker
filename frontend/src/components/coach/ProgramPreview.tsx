import { useMemo, useState } from 'react';
import type { Program } from '../../lib/coach/coachPrograms';
import { WEEKDAY_LABELS } from '../../lib/coach/weekdays';
import { protocolText, rowsOf } from '../../lib/coach/prescription';
import { restLabel } from '../../lib/coach/today';
import { getExerciseMap, useExerciseCatalog } from '../../lib/workout/exercises';
import { programTitle } from '../../lib/coach/programTitle';
import '../../styles/program-preview.css';

/**
 * A programme read at a glance: one week on screen, its days side by side, and every exercise on
 * one line with what was prescribed. Longer programmes switch week with the tabs.
 */
export function ProgramPreview({ program }: { program: Program }) {
  const catalog = useExerciseCatalog();
  const byId = useMemo(() => getExerciseMap([], catalog.data ?? []), [catalog.data]);
  const days = [...program.days].sort((a, b) => a.week - b.week || a.dayIndex - b.dayIndex);
  const weeks = [...new Set(days.map((day) => day.week))];
  const [picked, setPicked] = useState(weeks[0] ?? 1);
  const week = weeks.includes(picked) ? picked : (weeks[0] ?? 1);
  return (
    <section className="pp" aria-label="Vista previa del programa">
      <header className="pp-head">
        <h2>{programTitle(program.name) || 'Programa sin nombre'}</h2>
        <p>
          {program.weeks} {program.weeks === 1 ? 'semana' : 'semanas'} · {program.days.length}{' '}
          {program.days.length === 1 ? 'sesión' : 'sesiones'}
        </p>
        {weeks.length > 1 && (
          <div className="pp-weeks" role="group" aria-label="Semana del programa">
            {weeks.map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={n === week}
                aria-label={`Semana ${n}`}
                onClick={() => setPicked(n)}
              >
                {n}
              </button>
            ))}
          </div>
        )}
      </header>
      {program.notes && <p className="pp-note">{program.notes}</p>}
      {!days.length && <p className="pp-empty">Todavía no hay sesiones.</p>}
      <ol className="pp-days">
        {days
          .filter((day) => day.week === week)
          .map((day) => {
            const sets = day.exercises.reduce((n, e) => n + rowsOf(e).length, 0);
            return (
              <li
                key={`${day.week}-${day.dayIndex}`}
                className="pp-day"
                aria-label={`${WEEKDAY_LABELS[day.dayIndex - 1]} · ${day.name}`}
              >
                <header>
                  <small>{WEEKDAY_LABELS[day.dayIndex - 1].slice(0, 3)}</small>
                  <strong>{day.name || 'Sesión'}</strong>
                  <span>
                    {day.exercises.length} ej · {sets} {sets === 1 ? 'serie' : 'series'}
                  </span>
                </header>
                {day.notes && <p className="pp-note">{day.notes}</p>}
                {!day.exercises.length && <p className="pp-empty">Día sin ejercicios.</p>}
                <ol>
                  {day.exercises.map((exercise, index) => {
                    const variant = [exercise.variantGrip, exercise.variantMachine]
                      .filter(Boolean)
                      .join(' · ');
                    return (
                      <li key={index} data-superset={exercise.supersetGroup != null || undefined}>
                        <span className="pp-name">
                          {exercise.exerciseName ||
                            byId.get(exercise.exerciseId)?.name ||
                            'Ejercicio'}
                          {variant && <small> · {variant}</small>}
                        </span>
                        <span className="pp-dose">
                          {protocolText(exercise, true)}
                          {exercise.restSeconds != null &&
                            ` · desc. ${restLabel(exercise.restSeconds)}`}
                        </span>
                        {exercise.notes && <span className="pp-ex-note">{exercise.notes}</span>}
                      </li>
                    );
                  })}
                </ol>
              </li>
            );
          })}
      </ol>
    </section>
  );
}
