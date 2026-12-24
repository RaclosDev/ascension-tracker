import { Link } from 'react-router-dom';
import { useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { completedSets, setsText } from '@/lib/workout/format';
import { ExerciseThumbs } from '@/components/workout/ExerciseThumbs';
import { formatCoachDate, useClientNamedExercises, type CoachClient } from '@/lib/coach/api';
import { useAthleteCalendar, type CalendarDay } from '@/lib/coach/calendar';
import { useClientCheckins, SCORE_LABELS, SCORE_KEYS } from '@/lib/coach/checkins';
import { useExerciseCatalog, getExerciseMap } from '@/lib/workout/exercises';
import { overlapsWeek } from '@/lib/coach/weeks';
import type { ProgramAssignment } from '@/lib/coach/coachPrograms';
import { usePrescribedWorkouts, useSessionNames } from '@/lib/coach/sessions';
import { DayFacts } from './calendar/DayFacts';
import { dayNotes, longDate, weekRange } from './calendar/AthleteCalendar';
import { WeekStrip } from './calendar/WeekStrip';
import { ProgramSessions } from './ProgramSessions';
import '../../styles/coach-calendar.css';
import { who } from '@/lib/coach/who';
import { isUnavailable } from '@/lib/workout/api';
import { QueryErrorNotice } from '@/components/QueryErrorNotice';

/** What a day of a reviewed week says in the column: what was planned and whether it was trained. */
const reviewed = (day: CalendarDay, session: string | null, planned: boolean) => {
  const done = day.workouts.length > 0;
  const noted = day.checkin ? 'seguimiento' : dayNotes(day) ? 'con notas' : '';
  const state = done ? 'Registrado' : session != null && day.past ? 'Sin registrar' : '';
  return {
    title:
      day.workouts.length > 1
        ? `${day.workouts.length} entrenos`
        : session != null
          ? session || 'Sesión'
          : done
            ? day.workouts[0].name || 'Entreno'
            : planned
              ? 'Descanso'
              : '—',
    detail: [state, noted].filter(Boolean).join(' · ') || undefined,
    muted: session == null && !done,
  };
};

/** A past week read the way it was planned: the days in a column, and beside them the week or the open day. */
export function WeekReview({
  link,
  week,
  assignments,
}: {
  link: CoachClient;
  week: string;
  assignments: ProgramAssignment[];
}) {
  const linkId = link.linkId;
  const [picked, setPicked] = useState<{ week: string; day: number } | null>(null);
  const calendar = useAthleteCalendar(link, week, 1).weeks[0];
  const checkins = useClientCheckins(linkId);
  const custom = useClientNamedExercises(linkId);
  const catalog = useExerciseCatalog();
  const exercises = useMemo(
    () => getExerciseMap(custom.data ?? [], catalog.data ?? []),
    [custom.data, catalog.data],
  );
  const exerciseName = (id: string) => exercises.get(id)?.name ?? 'Ejercicio';
  const relevant = assignments.filter((a) => overlapsWeek(a, week));
  const current = relevant.filter((a) => a.status !== 'ENDED');
  const previous = current.length ? relevant.filter((a) => a.status === 'ENDED') : [];
  const visible = current.length ? current : relevant;
  const checkin = checkins.data?.find((c) => c.weekStart === week);
  // The comment is already above: an answer that repeats it word for word is not shown twice.
  const said = (checkin?.answers ?? []).filter(
    ({ answer }) => answer.trim() && answer.trim() !== checkin?.notes?.trim(),
  );
  // The day belongs to the week it was picked in: moving to another week opens that week whole.
  // The strip and the list below read the same plans: what the athlete had, not what was edited later.
  const names = useSessionNames(
    linkId,
    relevant.map((a) => a.id),
  );
  const sessionOf = (d: CalendarDay) =>
    names ? (names.get(d.date) ?? null) : (d.session?.name ?? null);
  const planned = calendar.days.some((d) => sessionOf(d) != null);
  const answered = usePrescribedWorkouts(
    linkId,
    relevant.map((a) => a.id),
  );
  const free = calendar.days.flatMap((d) =>
    d.workouts
      .filter((workout) => answered && !answered.has(workout.id))
      .map((workout) => ({ day: d, workout })),
  );
  const day = picked?.week === week ? calendar.days[picked.day - 1] : null;
  return (
    <section data-tour="week-review" className="cal-body week-review" data-panel="wide">
      <WeekStrip
        week={calendar}
        selected={day?.dayIndex ?? null}
        onSelect={(dayIndex) => setPicked({ week, day: dayIndex })}
        whole={{ label: 'Semana completa', onSelect: () => setPicked(null) }}
        fact={(d) => reviewed(d, sessionOf(d), planned)}
      />
      <div className="cal-panel">
        <div className="card week-panel">
          <header className="week-panel-head">
            <h2 className="week-review-title">
              {day ? longDate(day.date) : `Semana del ${weekRange(week)}`}
            </h2>
          </header>
          {day ? (
            <div className="week-panel-body cal-day-body" data-wide="">
              <div className="cal-day-main">
                <h3 className="week-review-label">Pautado y registrado</h3>
                {/* The day's session may belong to a block that ended later in the week (republished
                    midweek): every block of the week is asked, and the one that had it answers. */}
                {sessionOf(day) == null && (
                  <p className="week-panel-hint">Sin sesión pautada este día.</p>
                )}
                {sessionOf(day) != null &&
                  relevant.map((a) => (
                    <ProgramSessions
                      key={a.id}
                      linkId={linkId}
                      assignmentId={a.id}
                      weekStart={week}
                      date={day.date}
                      exerciseName={exerciseName}
                      quiet
                    />
                  ))}
              </div>
              <DayFacts day={day} link={link} />
            </div>
          ) : (
            <div className="week-panel-body cal-day-body" data-wide="">
              <div className="cal-day-main">
                <h3 className="week-review-label">
                  {relevant.length || !free.length ? 'Pautado y registrado' : 'Entrenos libres'}
                </h3>
                {relevant.length === 0 && free.length === 0 && (
                  <p className="week-panel-hint">Nada pautado ni registrado</p>
                )}
                {/* Every block that had sessions this week, in the order they ran: the days already
                    trained under a block replaced midweek come first, not folded away. */}
                {[...previous, ...visible]
                  .sort((a, b) => a.startDate.localeCompare(b.startDate))
                  .map((a) => (
                    <ProgramSessions
                      key={a.id}
                      linkId={linkId}
                      assignmentId={a.id}
                      weekStart={week}
                      exerciseName={exerciseName}
                      quiet
                    />
                  ))}
                {/* What they trained on their own, whether or not the week had a plan. */}
                {relevant.length > 0 && free.length > 0 && (
                  <h3 className="week-review-label">Entrenos libres</h3>
                )}
                {free.length > 0 && (
                  <ul className="week-free">
                    {free.map(({ day: on, workout }) => (
                      <li key={workout.id}>
                        <Link
                          to={`/entrenador/atletas/${linkId}/entrenos/${encodeURIComponent(workout.id)}`}
                        >
                          <span>
                            <strong>{workout.name || 'Entreno'}</strong>
                            <small>
                              {longDate(on.date)} · {setsText(completedSets(workout.exercises))}
                            </small>
                          </span>
                          <ExerciseThumbs
                            ids={workout.exercises.map((e) => e.exerciseId)}
                            max={6}
                          />
                          <ChevronRight size={16} aria-hidden />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="day-fact-links">
                  <Link to={`/entrenador/atletas/${linkId}?seccion=entrenamiento`}>
                    Ver historial
                  </Link>
                </p>
              </div>
              <aside className="week-review-feedback">
                <h3 className="week-review-label">Seguimiento</h3>
                {!checkins.isError && isUnavailable(checkins) && (
                  <QueryErrorNotice retry={() => void checkins.refetch()} pending />
                )}
                {checkins.isLoading && (
                  <p role="status" className="state-loading">
                    Cargando…
                  </p>
                )}
                {checkins.isError && (
                  <p role="alert">
                    No se pudo cargar el seguimiento.{' '}
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => void checkins.refetch()}
                    >
                      Reintentar
                    </button>
                  </p>
                )}
                {checkin ? (
                  <>
                    <dl className="coach-review-scores">
                      {SCORE_KEYS.filter((k) => checkin[k] != null).map((k) => (
                        <div key={k}>
                          <dt>{SCORE_LABELS[k]}</dt>
                          <dd>{checkin[k]}/5</dd>
                        </div>
                      ))}
                    </dl>
                    {checkin.notes && <p className="whitespace-pre-wrap">{checkin.notes}</p>}
                    {(said.length > 0 ||
                      checkin.coachReply ||
                      checkin.updates?.some((update) => update.role === 'CLIENT')) && (
                      <div className="coach-review-conversation-box">
                        <details className="coach-review-conversation">
                          <summary>Respuestas y conversación</summary>
                          {said.map((a, i) => (
                            <div key={i}>
                              <strong>{a.question}</strong>
                              <p className="whitespace-pre-wrap">{a.answer}</p>
                            </div>
                          ))}
                          {checkin.coachReply && (
                            <blockquote className="border-l-2 pl-3">
                              <strong>Tu respuesta</strong>
                              <p className="whitespace-pre-wrap">{checkin.coachReply}</p>
                            </blockquote>
                          )}
                          {checkin.updates
                            ?.filter((update) => update.role === 'CLIENT')
                            .map((update, i) => (
                              <blockquote key={i} className="border-l-2 pl-3">
                                <strong>
                                  Actualización del {who.one} · {formatCoachDate(update.createdAt)}
                                </strong>
                                <p className="whitespace-pre-wrap">{update.body}</p>
                              </blockquote>
                            ))}
                        </details>
                      </div>
                    )}
                  </>
                ) : (
                  !checkins.isPending &&
                  !checkins.isError && <p className="week-panel-hint">Sin enviar</p>
                )}
                <p className="day-fact-links">
                  <Link to={`/entrenador/atletas/${linkId}?seccion=revisiones`}>
                    Ver seguimientos
                  </Link>
                </p>
              </aside>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
