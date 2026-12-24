import { firstFreeMonday } from '@/lib/coach/assignMany';
import { programTitle } from '@/lib/coach/programTitle';
import { isLibraryPlan, shiftWeek, weekDate, type SavedWeek } from '@/lib/coach/weeks';
import { useCoachBlock } from '@/lib/coach/blocks';
import { confirmAction } from '../../lib/confirmation';
import { Fragment, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { differenceInCalendarDays, format, parseISO } from 'date-fns';
import { ChevronDown, Library } from 'lucide-react';
import toast from 'react-hot-toast';
import { useClientNamedExercises, formatCoachDate, apiErrorMessage } from '../../lib/coach/api';
import {
  useAssignProgram,
  useClientAssignments,
  useCoachPrograms,
  useCoachProgram,
  useEndAssignment,
  type ProgramAssignment,
  type ProgramSummary,
} from '../../lib/coach/coachPrograms';
import { useExerciseCatalog, getExerciseMap } from '../../lib/workout/exercises';
import { ProgramSessions } from './ProgramSessions';
import { QueryState } from './ClientSection';
import { ProgramPreview } from './ProgramPreview';
import { Select } from '@/components/ui/select';
import { DatePicker } from '@/components/ui/date-picker';
import { useAthleteLinks } from './AthleteShell';
import { usePowerProfile } from '../../lib/coach/powerlifting';
import { rowsOf } from '../../lib/coach/prescription';

/** The library's own three shelves, so two dozen names are not one long list. */
const KINDS: { label: string; matches: (p: ProgramSummary) => boolean }[] = [
  { label: 'Sesiones', matches: (p) => p.weeks === 1 && p.dayCount <= 1 },
  { label: 'Semanas', matches: (p) => p.weeks === 1 && p.dayCount > 1 },
  { label: 'Bloques', matches: (p) => p.weeks > 1 },
];

const LIFT_NAMES: Record<string, string> = {
  squat: 'sentadilla',
  bench: 'banca',
  deadlift: 'peso muerto',
};
import '../../styles/coach-programs.css';
import { who } from '@/lib/coach/who';
import { AvoidedNotice } from './editor/AvoidedMark';

/** Where each running or scheduled plan stops: its last week, or the date it was cut short. */
const planEnd = (a: ProgramAssignment) => {
  // Calendar weeks, not hours: the week the clocks change is an hour longer or shorter.
  // From the Monday of its first week: one begun on a Tuesday still ends on a Sunday.
  const end = shiftWeek(weekDate(parseISO(a.startDate)), a.weeks);
  return a.effectiveUntil && a.effectiveUntil < end ? a.effectiveUntil : end;
};
/** The Monday on or after a date. */
const mondayFrom = (iso: string) => {
  const date = parseISO(iso);
  const untilMonday = (8 - date.getDay()) % 7;
  return format(
    new Date(date.getFullYear(), date.getMonth(), date.getDate() + untilMonday),
    'yyyy-MM-dd',
  );
};

/** Taken away before its first day: it never ran, so it did not finish either. */
const neverStarted = (a: ProgramAssignment) =>
  a.status === 'ENDED' && !!a.endedAt && a.endedAt.slice(0, 10) < a.startDate;

const statusText = (a: ProgramAssignment) =>
  a.status === 'SCHEDULED'
    ? 'Programado'
    : a.status !== 'ENDED'
      ? 'En curso'
      : neverStarted(a)
        ? 'Cancelado'
        : 'Terminado';

export default function ProgramsSection({
  linkId,
  canAssign,
}: {
  linkId: string;
  canAssign: boolean;
}) {
  const assignments = useClientAssignments(linkId);
  const library = useCoachPrograms();
  const { viewHref } = useAthleteLinks(linkId);
  const assign = useAssignProgram(linkId);
  const end = useEndAssignment(linkId);
  const [params] = useSearchParams();
  const [programId, setProgramId] = useState(() => params.get('programa') ?? '');
  const selected = useCoachProgram(programId || null);
  const ready = library.data?.filter((program) => program.status !== 'DRAFT') ?? [];
  // A programme is written Monday to Sunday: starting mid-week would leave its first sessions out.
  const nextMonday = mondayFrom(format(new Date(), 'yyyy-MM-dd'));
  // A new block goes where it fits without touching anything already planned.
  const planned = (assignments.data ?? []).filter((a) => a.status !== 'ENDED');
  // Weeks written by hand, sent or not, cover whatever a template brings: they count as taken too.
  const ahead = useCoachBlock(linkId, nextMonday, 12);
  const written = (weeks: SavedWeek[] | undefined) =>
    (weeks ?? []).filter(
      (week) =>
        week.version > 0 && (week.content.program.days.length > 0 || !!week.content.privateNotes),
    );
  const plannedUntil = [
    ...planned.map(planEnd),
    ...written(ahead.data?.weeks).map((week) => shiftWeek(week.weekStart, 1)),
  ].reduce((last, end) => (end > last ? end : last), '');
  const firstFree = firstFreeMonday(planned, ahead.data?.weeks ?? [], selected.data?.weeks ?? 1);
  const [chosenDate, setStartDate] = useState<string | null>(null);
  const startDate = chosenDate ?? firstFree;
  // Weeks already planned from the chosen start: they would be replaced, so they are counted aloud.
  // What is under way stops there; of what is scheduled later, only what begins inside the new block.
  const blockEnd = shiftWeek(weekDate(parseISO(startDate)), selected.data?.weeks ?? 1);
  const replaced = new Set<string>();
  for (const a of planned) {
    if (a.startDate >= blockEnd) continue;
    const from = a.startDate > startDate ? a.startDate : startDate;
    for (let week = weekDate(parseISO(from)); week < planEnd(a); week = shiftWeek(week, 1))
      replaced.add(week);
  }
  const startWeek = weekDate(parseISO(startDate));
  const inside = useCoachBlock(linkId, startWeek, Math.min(12, selected.data?.weeks ?? 1));
  const covering = (inside.data?.weeks ?? []).filter(
    (week) => week.version > 0 && week.weekStart >= startWeek && week.weekStart < blockEnd,
  );
  for (const week of written(covering)) replaced.add(week.weekStart);
  const replacedWeeks = replaced.size;
  const [openAssignment, setOpenAssignment] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const power = usePowerProfile(linkId);
  // A programme in percentages needs the athlete's training max of each lift it uses: say so before assigning.
  const missingMax = useMemo(() => {
    const maxes = power.data?.profile?.trainingMax as Record<string, number | null> | undefined;
    const lifts = new Set(
      (selected.data?.days ?? []).flatMap((day) =>
        day.exercises.flatMap((exercise) =>
          rowsOf(exercise).flatMap((row) =>
            row.load && row.load.mode !== 'KG' && row.load.lift ? [row.load.lift] : [],
          ),
        ),
      ),
    );
    return [...lifts].filter((lift) => !(maxes?.[lift] && maxes[lift]! > 0));
  }, [selected.data, power.data]);
  const [failure, setFailure] = useState<string | null>(null);
  const custom = useClientNamedExercises(linkId);
  const catalog = useExerciseCatalog();
  const exerciseMap = useMemo(
    () => getExerciseMap(custom.data ?? [], catalog.data ?? []),
    [custom.data, catalog.data],
  );
  const exerciseName = (id: string) => exerciseMap.get(id)?.name ?? 'Ejercicio';
  const programs = (assignments.data ?? []).filter(isLibraryPlan);
  // What is running, then what comes next in the order it comes, then what is over.
  const ORDER = { ACTIVE: 0, SCHEDULED: 1, ENDED: 2 } as Record<string, number>;
  const fromLibrary = programs
    .filter((a) => showHistory || a.status !== 'ENDED')
    .sort(
      (a, b) =>
        (ORDER[a.status] ?? 0) - (ORDER[b.status] ?? 0) ||
        (a.status === 'ENDED' ? -1 : 1) * a.startDate.localeCompare(b.startDate),
    );
  const hasEnded = programs.some((a) => a.status === 'ENDED');

  const row = (a: ProgramAssignment) => {
    // The week of the program that today falls in, for the ones running now.
    const week = Math.min(
      a.weeks,
      Math.floor(differenceInCalendarDays(new Date(), parseISO(a.startDate)) / 7) + 1,
    );
    const open = openAssignment === a.id;
    return (
      <li key={a.id} className="pg-item" data-open={open || undefined}>
        <div className="pg-item-row">
          <div className="pg-item-text">
            <span className="pg-status" data-status={a.status}>
              {statusText(a)}
            </span>
            <strong>{programTitle(a.programName)}</strong>
            <small>
              {`${a.weeks} ${a.weeks === 1 ? 'semana' : 'semanas'}`}
              {!neverStarted(a) &&
                ` · ${a.status === 'SCHEDULED' ? 'empieza' : 'empezó'} el ${formatCoachDate(a.startDate)}`}
              {a.status === 'ENDED' &&
                a.endedAt &&
                ` · ${neverStarted(a) ? 'cancelado' : 'terminado'} el ${formatCoachDate(a.endedAt)}`}
            </small>
          </div>
          {a.status === 'ACTIVE' && a.weeks > 1 && (
            <div className="pg-progress">
              <span>
                Semana <b>{week}</b> de {a.weeks}
              </span>
              <span className="pg-bar" aria-hidden="true">
                <span style={{ width: `${(week / a.weeks) * 100}%` }} />
              </span>
            </div>
          )}
          <div className="pg-actions">
            {a.status !== 'ENDED' && canAssign && (
              <Link
                className="btn btn-secondary"
                to={`/entrenador/atletas/${encodeURIComponent(linkId)}/programas/${encodeURIComponent(a.id)}/adaptar`}
              >
                Adaptar
              </Link>
            )}
            <button
              type="button"
              className="btn btn-secondary pg-toggle"
              aria-expanded={open}
              onClick={() => setOpenAssignment(open ? null : a.id)}
            >
              {/* One label, open or closed: the arrow and aria-expanded say which. */}
              Sesiones
              <ChevronDown size={15} aria-hidden />
            </button>
            {a.status !== 'ENDED' && canAssign && (
              <button
                type="button"
                className="pg-end"
                aria-label={`${a.status === 'SCHEDULED' ? 'Cancelar' : 'Terminar'} ${programTitle(a.programName)}`}
                disabled={end.isPending}
                onClick={async () => {
                  if (
                    !(await confirmAction({
                      ...(a.status === 'SCHEDULED'
                        ? {
                            title: 'Cancelar programación',
                            description: `«${programTitle(a.programName)}» ya no empezará el ${formatCoachDate(a.startDate)}: ${a.weeks === 1 ? 'esa semana queda libre' : `esas ${a.weeks} semanas quedan libres`}.`,
                            confirmLabel: 'Cancelar programación',
                            cancelLabel: 'Volver',
                          }
                        : {
                            title: 'Terminar plantilla',
                            description: `¿Terminar «${programTitle(a.programName)}»? Tu ${who.one} conserva su copia.`,
                            confirmLabel: 'Terminar plantilla',
                          }),
                      destructive: true,
                    }))
                  )
                    return;
                  end.mutate(a.id, {
                    onError: (e) => toast.error(apiErrorMessage(e, 'No se pudo terminar')),
                  });
                }}
              >
                {a.status === 'SCHEDULED' ? 'Cancelar programación' : 'Terminar'}
              </button>
            )}
          </div>
        </div>
        {open && (
          <ProgramSessions linkId={linkId} assignmentId={a.id} exerciseName={exerciseName} />
        )}
      </li>
    );
  };

  const submit = async () => {
    if (!programId || !startDate || !selected.data || selected.data.status === 'DRAFT') return;
    if (
      replacedWeeks > 0 &&
      !(await confirmAction({
        title: `Sustituir ${replacedWeeks} ${replacedWeeks === 1 ? 'semana pautada' : 'semanas pautadas'}`,
        description: `La primera semana libre es la del ${formatCoachDate(firstFree)}. Los entrenos hechos se conservan; los borradores de esas semanas, no.`,
        confirmLabel: `Sustituir ${replacedWeeks} ${replacedWeeks === 1 ? 'semana' : 'semanas'}`,
        destructive: true,
      }))
    )
      return;
    assign.mutate(
      {
        programId,
        startDate,
        programUpdatedAt: selected.data.updatedAt,
        ...(covering.length > 0 && { replaceWeeks: true }),
      },
      {
        onSuccess: () => {
          setProgramId('');
          setFailure(null);
          toast.success(`Asignado: empieza el ${formatCoachDate(startDate)}`);
        },
        onError: (e) => {
          // Next to the button, not only in a toast that may go unseen.
          setFailure(apiErrorMessage(e, 'No se pudo asignar la plantilla'));
          void selected.refetch();
        },
      },
    );
  };

  const historyToggle = hasEnded && (
    <button
      type="button"
      className="pg-link"
      aria-expanded={showHistory}
      onClick={() => setShowHistory(!showHistory)}
    >
      {showHistory ? 'Ocultar plantillas anteriores' : 'Ver plantillas anteriores'}
    </button>
  );
  return (
    <div className="pg">
      <div className="pg-main">
        <section className="card pg-card" aria-labelledby="pg-library-title">
          <header className="pg-head">
            <h2 id="pg-library-title">
              <Library size={16} aria-hidden /> Plantillas de este {who.one}
            </h2>
            {historyToggle}
          </header>
          <QueryState of={[assignments]} />
          {assignments.data && fromLibrary.length === 0 && (
            <p className="pg-empty">
              {programs.length === 0
                ? 'Sin plantilla. Asígnale una y sus semanas se rellenan solas.'
                : 'Ninguna plantilla de tu biblioteca en marcha.'}
            </p>
          )}
          {fromLibrary.length > 0 && <ul className="pg-list">{fromLibrary.map(row)}</ul>}
        </section>
      </div>
      <aside className="card pg-card pg-assign" aria-labelledby="pg-assign-title">
        <h2 id="pg-assign-title" className="sr-only">
          Asignar una plantilla
        </h2>
        {!canAssign && (
          <p className="pg-hint">
            Para asignarle plantillas, tu {who.one} tiene que darte el permiso «Pautar
            entrenamiento» en sus ajustes.
          </p>
        )}
        {canAssign && library.isError && (
          <p role="alert">
            No se pudo cargar la biblioteca.{' '}
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void library.refetch()}
            >
              Reintentar
            </button>
          </p>
        )}
        {canAssign && library.data && ready.length === 0 && (
          <p className="pg-hint">
            Prepara una plantilla y márcala como lista en tu{' '}
            <Link to="/entrenador/planificacion?pestana=programas">biblioteca</Link> para asignarla.
          </p>
        )}
        {canAssign && ready.length > 0 && (
          <div className="pg-form">
            <label>
              Plantilla
              <Select
                className="form-input min-h-11"
                value={programId}
                onChange={(e) => setProgramId(e.target.value)}
              >
                <option value="">Elige una plantilla</option>
                {KINDS.map(({ label, matches }) => {
                  const group = ready.filter(matches);
                  return (
                    group.length > 0 && (
                      <Fragment key={label}>
                        <option value={label} disabled>
                          {label}
                        </option>
                        {group.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </Fragment>
                    )
                  );
                })}
              </Select>
            </label>
            <label>
              Empieza el
              <DatePicker
                className="form-input min-h-11"
                aria-label="Empieza el"
                value={startDate}
                required
                starts
                onChange={setStartDate}
              />
            </label>
            <button
              type="button"
              className="btn btn-primary"
              disabled={
                !programId ||
                !startDate ||
                assign.isPending ||
                !selected.data ||
                selected.data.status === 'DRAFT' ||
                selected.isFetching ||
                assignments.isError ||
                assignments.isPending ||
                ahead.isPending ||
                inside.isPending ||
                inside.isPlaceholderData ||
                missingMax.length > 0
              }
              onClick={submit}
            >
              Asignar
            </button>
            <AvoidedNotice program={selected.data} />
            {programId && missingMax.length > 0 && (
              <p role="alert" className="pg-warn">
                Falta su máximo de {missingMax.map((lift) => LIFT_NAMES[lift] ?? lift).join(', ')}.{' '}
                <Link
                  className="pg-link"
                  to={viewHref(power.data?.profile?.enabled ? 'powerlifting' : 'gestion')}
                >
                  {power.data?.profile?.enabled ? 'Añadirlo' : 'Activar powerlifting'}
                </Link>
              </p>
            )}
            {failure && (
              <p role="alert" className="pg-warn">
                {failure}
              </p>
            )}
            {programId && selected.isLoading && (
              <p role="status" className="state-loading">
                Cargando vista previa…
              </p>
            )}
            {programId && selected.isError && (
              <p role="alert">
                No se pudo cargar la vista previa.{' '}
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => void selected.refetch()}
                >
                  Reintentar
                </button>
              </p>
            )}
            {selected.data && (
              <>
                {startDate === firstFree && plannedUntil > nextMonday && (
                  <p className="pg-hint">Su primera semana libre</p>
                )}
                {replacedWeeks > 0 && (
                  <p role="alert" className="pg-warn">
                    Desde esa fecha ya hay {replacedWeeks}{' '}
                    {replacedWeeks === 1 ? 'semana pautada' : 'semanas pautadas'} (hasta el{' '}
                    {formatCoachDate(plannedUntil)}) que se sustituirían. La primera semana libre es
                    la del{' '}
                    <button
                      type="button"
                      className="pg-link"
                      onClick={() => setStartDate(firstFree)}
                    >
                      {formatCoachDate(firstFree)}
                    </button>
                    .
                  </p>
                )}
                {selected.data.status === 'DRAFT' && (
                  <p role="alert">
                    Esta plantilla ha vuelto a borrador. Márcala como lista antes de asignarla.
                  </p>
                )}
              </>
            )}
          </div>
        )}
      </aside>
      {canAssign && selected.data && (
        <div className="pg-preview">
          <ProgramPreview program={selected.data} />
        </div>
      )}
    </div>
  );
}
