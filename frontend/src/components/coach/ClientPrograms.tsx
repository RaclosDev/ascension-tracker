import { programTitle } from '@/lib/coach/programTitle';
import { confirmAction } from '../../lib/confirmation';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { differenceInCalendarDays, format, parseISO } from 'date-fns';
import { ChevronDown, Library } from 'lucide-react';
import toast from 'react-hot-toast';
import { useClientCustomExercises, formatCoachDate, apiErrorMessage } from '../../lib/coach/api';
import {
  useAssignProgram,
  useClientAssignments,
  useCoachPrograms,
  useCoachProgram,
  useEndAssignment,
  type ProgramAssignment,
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

const LIFT_NAMES: Record<string, string> = {
  squat: 'sentadilla',
  bench: 'banca',
  deadlift: 'peso muerto',
};
import '../../styles/coach-programs.css';
import { who } from '@/lib/coach/who';

/** Where each running or scheduled plan stops: its last week, or the date it was cut short. */
const planEnd = (a: ProgramAssignment) => {
  const end = format(
    new Date(parseISO(a.startDate).getTime() + a.weeks * 7 * 86_400_000),
    'yyyy-MM-dd',
  );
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

const statusText = (a: ProgramAssignment) =>
  a.status === 'SCHEDULED' ? 'Programado' : a.status === 'ENDED' ? 'Terminado' : 'En curso';

export default function ProgramsSection({
  linkId,
  canAssign,
}: {
  linkId: string;
  canAssign: boolean;
}) {
  const assignments = useClientAssignments(linkId);
  const library = useCoachPrograms();
  const { sectionHref, viewHref } = useAthleteLinks(linkId);
  const assign = useAssignProgram(linkId);
  const end = useEndAssignment(linkId);
  const [params] = useSearchParams();
  const [programId, setProgramId] = useState(() => params.get('programa') ?? '');
  const selected = useCoachProgram(programId || null);
  const ready = library.data?.filter((program) => program.status !== 'DRAFT') ?? [];
  // A programme is written Monday to Sunday: starting mid-week would leave its first sessions out.
  const nextMonday = mondayFrom(format(new Date(), 'yyyy-MM-dd'));
  // The first Monday nothing is planned yet: a new block goes after what is published, not over it.
  const planned = (assignments.data ?? []).filter((a) => a.status !== 'ENDED');
  const plannedUntil = planned.reduce((last, a) => (planEnd(a) > last ? planEnd(a) : last), '');
  const firstFree = plannedUntil > nextMonday ? mondayFrom(plannedUntil) : nextMonday;
  const [chosenDate, setStartDate] = useState<string | null>(null);
  const startDate = chosenDate ?? firstFree;
  // Weeks already planned from the chosen start: they would be replaced, so they are counted aloud.
  const replacedWeeks =
    plannedUntil > startDate
      ? Math.ceil(differenceInCalendarDays(parseISO(plannedUntil), parseISO(startDate)) / 7)
      : 0;
  const [openAssignment, setOpenAssignment] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const active = assignments.data?.find((a) => a.status === 'ACTIVE');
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
  const custom = useClientCustomExercises(linkId);
  const catalog = useExerciseCatalog();
  const exerciseMap = useMemo(
    () => getExerciseMap(custom.data ?? [], catalog.data ?? []),
    [custom.data, catalog.data],
  );
  const exerciseName = (id: string) => exerciseMap.get(id)?.name ?? 'Ejercicio';
  // Weeks published from Planificación reach the athlete as one-week plans with no library origin;
  // they live in Planificación, so this list keeps only the library programs.
  const programs = (assignments.data ?? []).filter(
    (a) => a.sourceProgramId !== null || a.weeks > 1,
  );
  const fromLibrary = programs.filter((a) => showHistory || a.status !== 'ENDED');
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
              {`${a.weeks} ${a.weeks === 1 ? 'semana' : 'semanas'} · empieza el ${formatCoachDate(a.startDate)}`}
              {a.status === 'ENDED' && a.endedAt && ` · terminado el ${formatCoachDate(a.endedAt)}`}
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
                aria-label={`Terminar ${programTitle(a.programName)}`}
                disabled={end.isPending}
                onClick={async () => {
                  if (
                    !(await confirmAction({
                      title: 'Terminar plantilla',
                      description: `¿Terminar «${programTitle(a.programName)}»? Tu ${who.one} conserva su copia.`,
                      confirmLabel: 'Terminar plantilla',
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
      (active || replacedWeeks > 0) &&
      !(await confirmAction({
        title:
          replacedWeeks > 0
            ? `Sustituir ${replacedWeeks} ${replacedWeeks === 1 ? 'semana pautada' : 'semanas pautadas'}`
            : 'Sustituir la plantilla en curso',
        description:
          replacedWeeks > 0
            ? `Desde el ${formatCoachDate(startDate)} hasta el ${formatCoachDate(plannedUntil)} ya hay ${replacedWeeks} ${replacedWeeks === 1 ? 'semana pautada' : 'semanas pautadas'}: la nueva plantilla las sustituye. La primera semana libre es la del ${formatCoachDate(firstFree)}. Los entrenamientos registrados se conservan.`
            : `«${programTitle(active!.programName)}» continuará hasta el ${formatCoachDate(startDate)}. Los entrenamientos registrados se conservan. ¿Asignar la nueva plantilla?`,
        confirmLabel:
          replacedWeeks > 0
            ? `Sustituir ${replacedWeeks} ${replacedWeeks === 1 ? 'semana' : 'semanas'}`
            : 'Asignar plantilla',
        destructive: replacedWeeks > 0,
      }))
    )
      return;
    assign.mutate(
      { programId, startDate, programUpdatedAt: selected.data.updatedAt },
      {
        onSuccess: () => {
          setProgramId('');
          setFailure(null);
          toast.success('Bloque asignado');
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
          <p className="pg-hint">
            Una plantilla es la base: cada semana se abre ya rellena en{' '}
            <Link className="pg-link" to={sectionHref('semana')}>
              Planificación
            </Link>
            , donde puedes cambiar solo esa semana y el resto sigue igual. Lo que ha entrenado está
            en{' '}
            <Link className="pg-link" to={viewHref('entrenos')}>
              Entrenos hechos
            </Link>
            .
          </p>
          <QueryState isLoading={assignments.isLoading} isError={assignments.isError} />
          {assignments.data && fromLibrary.length === 0 && (
            <p className="pg-empty">
              {programs.length === 0
                ? 'No sigue ninguna plantilla: sus semanas se pautan una a una en Planificación. Asígnale uno solo si quieres que las próximas se rellenen solas.'
                : 'Ninguna plantilla de tu biblioteca en marcha.'}
            </p>
          )}
          {fromLibrary.length > 0 && <ul className="pg-list">{fromLibrary.map(row)}</ul>}
        </section>
      </div>
      <aside className="card pg-card pg-assign" aria-labelledby="pg-assign-title">
        <header className="pg-head">
          <h2 id="pg-assign-title">Asignar una plantilla</h2>
        </header>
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
            <Link to="/entrenador/planificacion?pestana=programas">biblioteca</Link> para asignarlo.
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
                {ready.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </label>
            <label>
              Empieza el
              <DatePicker
                className="form-input min-h-11"
                aria-label="Empieza el"
                value={startDate}
                required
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
                missingMax.length > 0
              }
              onClick={submit}
            >
              Asignar
            </button>
            {programId && missingMax.length > 0 && (
              <p role="alert" className="pg-warn">
                Esta plantilla pauta en porcentajes y falta su TM (máximo de entrenamiento) de{' '}
                {missingMax.map((lift) => LIFT_NAMES[lift] ?? lift).join(', ')}. Ponlo en{' '}
                <Link
                  className="pg-link"
                  to={viewHref(power.data?.profile?.enabled ? 'powerlifting' : 'gestion')}
                >
                  Powerlifting › Resumen
                </Link>{' '}
                (se activa en Ajustes del {who.one} › Especialidad) y podrás asignarlo.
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
                <p className="pg-hint">
                  Se publicará una copia de esta plantilla solo para este {who.one}, con inicio el{' '}
                  {formatCoachDate(startDate)}.{' '}
                  {active && 'La plantilla actual continúa hasta esa fecha.'} Los registros
                  anteriores se conservan. La vista previa está debajo.
                </p>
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
                    Esta plantilla ha vuelto a borrador. Márcala como lista antes de asignarlo.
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
