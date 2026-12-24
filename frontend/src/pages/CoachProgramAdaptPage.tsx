import { confirmAction } from '../lib/confirmation';
import { Link, useParams } from 'react-router-dom';
import { useMemo, useState } from 'react';
import { addDays, differenceInCalendarWeeks, format, parseISO } from 'date-fns';
import { useSessionDraft } from '../hooks/useSessionDraft';
import { apiErrorMessage, formatCoachDate, personName, useCoachClient } from '../lib/coach/api';
import {
  useAdaptProgram,
  useAssignedProgram,
  useClientAssignments,
  type Program,
} from '../lib/coach/coachPrograms';
import { AthleteShell } from '../components/coach/AthleteShell';
import '../styles/coach-workspace.css';
import '../styles/coach-primitives.css';
import '../styles/coach-student.css';
import { shiftWeek, weekDate } from '../lib/coach/weeks';
import { ProgramEditor } from './CoachProgramEditorPage';
import { DatePicker } from '@/components/ui/date-picker';
import { who } from '@/lib/coach/who';
import { isUnavailable } from '@/lib/workout/api';
import { QueryErrorNotice } from '@/components/QueryErrorNotice';
import { AthleteAvoided, AthleteMaxes } from '@/components/coach/editor/prescribing';
import { usePowerProfile } from '@/lib/coach/powerlifting';
import { dropKilos } from '@/lib/coach/prescription';
import { kilosDiff } from '@/lib/coach/weekBoard';
import type { AvoidedExercise } from '@/lib/coach/setup';

const NONE: AvoidedExercise[] = [];
const NO_MAXES = {};

const isDate = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

const weeksBetween = (from: string, to: string) =>
  differenceInCalendarWeeks(parseISO(to), parseISO(from), { weekStartsOn: 1 });

/** The program from its week `skip + 1` on; past its end there is nothing to leave out. */
const fromWeek = (program: Program, skip: number): Program =>
  skip <= 0 || skip >= program.weeks
    ? program
    : {
        ...program,
        weeks: program.weeks - skip,
        days: program.days
          .filter((day) => day.week > skip)
          .map((day) => ({ ...day, week: day.week - skip })),
      };

export default function CoachProgramAdaptPage() {
  const { linkId = '', assignmentId = '' } = useParams();
  const client = useCoachClient(linkId);
  const program = useAssignedProgram(linkId, assignmentId);
  const publish = useAdaptProgram(linkId, assignmentId);
  const [dateError, setDateError] = useState<string | null>(null);
  const today = format(new Date(), 'yyyy-MM-dd');
  const assignments = useClientAssignments(linkId);
  const assignment = assignments.data?.find((a) => a.id === assignmentId);
  // One already running goes on from the week it is in; one still to come keeps its day.
  const scheduled = !!assignment && assignment.startDate > today;
  const skipped = assignment && !scheduled ? weeksBetween(assignment.startDate, today) : 0;
  const power = usePowerProfile(linkId, !!client.data?.permissions.training);
  const maxes: Partial<Record<string, number | null>> =
    power.data?.profile?.trainingMax ?? NO_MAXES;
  // What is written here is published with the training max of today, not with the kilos they had.
  const remaining = useMemo(
    () => (program.data ? dropKilos(fromWeek(program.data, skipped)) : null),
    [program.data, skipped],
  );
  const from = scheduled ? assignment.startDate : today;
  const date = useSessionDraft(`adapt-date:${linkId}:${assignmentId}:${from}`, from, isDate);
  const returnTo = `/entrenador/atletas/${encodeURIComponent(linkId)}?seccion=entrenamiento`;
  const allowed = client.data?.permissions.training && client.data.permissions.editTraining;

  if ([client, program, assignments].some((query) => !query.isError && isUnavailable(query)))
    return <QueryErrorNotice retry={() => undefined} pending />;
  if (client.isPending || program.isPending || assignments.isPending || power.isLoading)
    return (
      <p role="status" className="state-loading">
        Cargando programa del {who.one}…
      </p>
    );
  if (
    client.isError ||
    program.isError ||
    assignments.isError ||
    !client.data ||
    !remaining ||
    !allowed
  ) {
    return (
      <section className="card">
        <h1>Adaptación no disponible</h1>
        <p role="alert">
          {!allowed && client.data
            ? 'Necesitas permiso para pautar entrenamiento.'
            : apiErrorMessage(
                client.error ?? program.error ?? assignments.error,
                'No se pudo cargar el bloque.',
              )}
        </p>
        {(client.isError || program.isError || assignments.isError) && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              void client.refetch();
              void program.refetch();
              void assignments.refetch();
            }}
          >
            Reintentar
          </button>
        )}
        <Link to={returnTo} className="btn btn-secondary">
          Volver al {who.one}
        </Link>
      </section>
    );
  }

  const submit = async (adapted: Program) => {
    if (
      !isDate(date.value) ||
      date.value < format(new Date(), 'yyyy-MM-dd') ||
      date.value > format(addDays(new Date(), 365), 'yyyy-MM-dd')
    ) {
      setDateError('Elige una fecha entre hoy y los próximos 365 días.');
      return false;
    }
    setDateError(null);
    // Published for later, what the athlete does until then is not repeated.
    const later = scheduled ? 0 : weeksBetween(today, date.value);
    const next = fromWeek(adapted, later);
    if (!next.days.some((day) => day.exercises.length)) {
      setDateError('Desde esa fecha no queda ninguna sesión en la adaptación.');
      return false;
    }
    const when = formatCoachDate(date.value);
    const total = skipped + later;
    // Past its end nothing is left out: it is the whole adaptation again.
    const over = later > 0 && later >= adapted.weeks;
    // Weeks written by hand inside it give way too: they go back to being drafts.
    const first = weekDate(parseISO(date.value));
    const byHand = assignments.data.filter(
      (a) =>
        a.ownWeek &&
        a.status !== 'ENDED' &&
        weekDate(parseISO(a.startDate)) >= first &&
        a.startDate < shiftWeek(first, next.weeks),
    ).length;
    const has = fromWeek(program.data, over ? skipped : total);
    const kilos = kilosDiff(
      Array.from({ length: next.weeks }, (_, i) => ({
        before: has.days.filter((day) => day.week === i + 1),
        after: next.days.filter((day) => day.week === i + 1),
      })),
      (lift) => maxes[lift] ?? null,
    );
    if (
      !(await confirmAction({
        title: 'Publicar adaptación',
        description: `Solo para ${personName(client.data.client)}, desde el ${when}. ${
          !scheduled
            ? `${over ? 'Ese día el bloque ya habrá terminado: la adaptación empieza desde el principio. ' : total > 0 && total < (program.data?.weeks ?? 0) ? `Sigue por la semana ${total + 1}. ` : ''}Su programa actual continúa hasta esa fecha.`
            : date.value === from
              ? 'Sustituye al que iba a empezar ese día.'
              : `Iba a empezar el ${formatCoachDate(from)}: se ${date.value < from ? 'adelanta' : 'retrasa'} entero.`
        } Si ya hay una versión para ese día, se sustituirá.${
          byHand
            ? ` También ${byHand === 1 ? 'la semana que publicaste' : `las ${byHand} semanas que publicaste`} aparte.`
            : ''
        } Se conserva el historial.${kilos.length ? `\n\n${kilos.join('\n')}` : ''}`,
        confirmLabel: 'Publicar adaptación',
        enterAccepts: true,
        destructive: false,
      }))
    )
      return false;
    await publish.mutateAsync({ program: next, startDate: date.value });
    date.clear();
    return true;
  };

  const editor = (
    <ProgramEditor
      key={remaining.id}
      scope={skipped > 0 ? `${remaining.id}:${skipped}` : undefined}
      initial={remaining}
      publication={{
        returnTo,
        pending: publish.isPending,
        publish: submit,
        notice: date.notice && `Fecha: ${date.notice}`,
        controls: (
          <>
            <label className="coach-schedule-field flex flex-col gap-1 max-w-sm">
              Empieza la nueva versión el
              <DatePicker
                className="form-input min-h-11"
                required
                min={format(new Date(), 'yyyy-MM-dd')}
                max={format(addDays(new Date(), 365), 'yyyy-MM-dd')}
                value={date.value}
                disabled={publish.isPending}
                aria-invalid={!!dateError}
                aria-describedby={dateError ? 'adapt-date-error' : undefined}
                onChange={(value) => {
                  date.setValue(value);
                  setDateError(null);
                }}
              />
            </label>
            {dateError && (
              <p role="alert" id="adapt-date-error">
                {dateError}
              </p>
            )}
          </>
        ),
      }}
    />
  );

  // Inside the athlete's file: their week and their notes are one click away, and the draft waits here.
  return (
    <div className="coach-page coach-workspace coach-student athlete-page">
      <AthleteShell link={client.data} active="entrenamiento">
        <AthleteAvoided.Provider value={client.data.notes?.avoidedExercises ?? NONE}>
          <AthleteMaxes.Provider value={maxes}>{editor}</AthleteMaxes.Provider>
        </AthleteAvoided.Provider>
      </AthleteShell>
    </div>
  );
}
