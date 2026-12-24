import { EditedProgram } from '@/components/coach/editor/prescribing';
import { useUndoToast } from '@/components/coach/undoToast';
import {
  defaultItem,
  programCategory,
  programShelf,
  SHELF_TAB,
  useLibraryItems,
  useSaveLibraryItem,
} from '../lib/coach/library';
import { renameDays } from '../lib/coach/weekBoard';
import { putBack, tidySupersets } from '../lib/coach/superset';
import { confirmAction } from '../lib/confirmation';
import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft, Plus, Save } from 'lucide-react';
import { apiErrorMessage } from '../lib/coach/api';
import { useSessionDraft } from '../hooks/useSessionDraft';
import { useEditHistory } from '../hooks/use-edit-history';
import { ProgramPreview } from '../components/coach/ProgramPreview';
import { doseText, rowsOf } from '../lib/coach/prescription';
import { ApplyDialog, type Applying } from '../components/coach/ApplyDialog';
import { DraftNote } from '../components/coach/DraftNote';
import {
  MAX_WEEKS,
  WEEKDAY_LABELS,
  addDay,
  copyDay,
  copyWeek,
  emptyProgram,
  findDay,
  MAX_EXERCISES_PER_DAY,
  newExercise,
  programProblems,
  publishProblems,
  tooManyDays,
  isProgramDraft,
  removeDay,
  setWeeks,
  updateDay,
  useCoachProgram,
  weekHasPercent,
  useSaveProgram,
  type Program,
} from '../lib/coach/coachPrograms';
import { WeekBar } from '../components/coach/editor/WeekBar';
import { DayEditor } from '../components/coach/editor/DayEditor';
import { inputClass, inputStyle } from '../components/coach/editor/fields';
import { NumberInput } from '@/components/ui/number-input';
import {
  PROGRAM_DRAG_TYPE,
  ProgramExercisePanel,
} from '../components/coach/editor/ProgramExercisePanel';
import { who } from '@/lib/coach/who';
import { QueryErrorNotice } from '@/components/QueryErrorNotice';
import { isUnavailable } from '@/lib/workout/api';
import { AvoidedMark } from '../components/coach/editor/AvoidedMark';

const NEW_ID = 'nuevo';

/** Builder for one library program: weeks, the days of each week and the prescribed exercises. */
export default function CoachProgramEditorPage() {
  // Kept out of the editor, which starts again when another version arrives.
  const [applying, setApplying] = useState<Applying | null>(null);
  return (
    <>
      <LoadedProgram
        onApply={({ id, name, updatedAt }) =>
          id && setApplying({ row: { id, name, version: updatedAt }, kind: 'training' })
        }
      />
      {applying && <ApplyDialog applying={applying} onClose={() => setApplying(null)} />}
    </>
  );
}

function LoadedProgram({ onApply }: { onApply: (shown: Program) => void }) {
  const { programId = NEW_ID } = useParams();
  const isNew = programId === NEW_ID;
  const [search] = useSearchParams();
  const kind = search.get('tipo');
  const fresh = { ...emptyProgram(), weeks: kind === 'sesion' || kind === 'semana' ? 1 : 4 };
  const loaded = useCoachProgram(isNew ? null : programId);
  // Saving loads the editor again with the stored version: the week and day in hand stay open.
  const [place, setPlace] = useState<Place>({ week: 1, day: null });

  if (!isNew && loaded.isLoading) {
    return <Shell>{<p className="state-loading">Cargando…</p>}</Shell>;
  }
  if (!isNew && !loaded.isError && isUnavailable(loaded)) {
    return (
      <Shell>
        <QueryErrorNotice retry={() => void loaded.refetch()} pending={loaded.isFetching} />
      </Shell>
    );
  }
  if (!isNew && (loaded.isError || !loaded.data)) {
    return (
      <Shell>
        <p role="alert">{apiErrorMessage(loaded.error, 'No se encontró el bloque.')}</p>
      </Shell>
    );
  }
  // Keyed so a different program (or a fresh save) starts from its own data.
  return (
    <ProgramEditor
      key={`${programId}:${kind}:${loaded.data?.updatedAt ?? ''}`}
      initial={isNew ? (kind === 'sesion' ? addDay(fresh, 1, 1) : fresh) : (loaded.data as Program)}
      session={isNew ? kind === 'sesion' : isSession(loaded.data as Program)}
      place={place}
      onPlace={setPlace}
      onApply={onApply}
    />
  );
}

interface Place {
  week: number;
  day: number | null;
}
const sameProgram = (a: Program, b: Program) => JSON.stringify(a) === JSON.stringify(b);
const isSession = (program: Program) => program.weeks === 1 && program.days.length === 1;
const sizeOf = ({ weeks, days }: Program) => ({ weeks, dayCount: days.length });

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="fade-in">
      <Link to="/entrenador/planificacion" className="btn btn-secondary mb-4">
        <ArrowLeft size={16} aria-hidden /> Biblioteca
      </Link>
      {children}
    </div>
  );
}

interface IndividualPublication {
  returnTo: string;
  pending: boolean;
  controls: React.ReactNode;
  /** What is kept of the controls themselves. */
  notice: string | null;
  publish: (program: Program) => Promise<boolean>;
}

export function ProgramEditor({
  initial,
  scope,
  session = false,
  publication,
  place,
  onPlace,
  onApply,
}: {
  initial: Program;
  /** Tells apart what is kept of the same program opened from another point. */
  scope?: string;
  /** A single session: the editor leaves out weeks, weekdays and everything that copies between them. */
  session?: boolean;
  publication?: IndividualPublication;
  place?: Place;
  onPlace?: (place: Place) => void;
  onApply?: (shown: Program) => void;
}) {
  const navigate = useNavigate();
  const save = useSaveProgram();
  /** Saved as a new program: what stays on screen, with nothing to touch, until its own page opens. */
  const [created, setCreated] = useState<Program | null>(null);
  const pending = save.isPending || publication?.pending || created !== null;
  const draft = useSessionDraft(
    `program:${scope ?? initial.id ?? `new:${initial.weeks}:${initial.days.length}`}`,
    initial,
    isProgramDraft,
  );
  const program = created ?? draft.value;
  const dirty = draft.dirty;
  const stale = dirty && program.updatedAt !== initial.updatedAt;
  const [asWeek, setAsWeek] = useState(false);
  const items = useLibraryItems();
  const file = useSaveLibraryItem();
  const filed = items.data?.find((item) => item.type === 'PROGRAM' && item.id === program.id);
  const single =
    session && !asWeek && !publication && isSession(program) && filed?.category !== 'WEEK';
  const sizeName = single ? 'sesión' : program.weeks > 1 ? 'bloque' : 'semana';
  const [week, setWeek] = useState(place?.week ?? 1);
  const [preview, setPreview] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const problems = useMemo(() => programProblems(program), [program]);

  const undoToast = useUndoToast(!!pending);
  const latest = useRef(program);
  useEffect(() => {
    latest.current = program;
  });
  /** False when it would not fit: everything stays as it was. */
  const edit = (change: (p: Program) => Program) => {
    const next = change(latest.current);
    const many = tooManyDays(next);
    if (many && next.days.length > latest.current.days.length) {
      toast.error(many);
      return false;
    }
    // As in the planner: a day is called by its lift until the coach names it. A single session has its own name.
    const value = single ? next : renameDays(latest.current, next);
    latest.current = value;
    draft.setValue(value);
    setSaveError(null);
    return true;
  };

  useEditHistory({
    content: program,
    version: 0,
    same: sameProgram,
    enabled: !pending && !preview,
    apply: (next) => {
      latest.current = next;
      draft.setValue(next);
      setSaveError(null);
    },
  });
  const removeExercise = (dayIndex: number, index: number) => {
    const before = findDay(program, currentWeek, dayIndex)?.exercises;
    const removed = before?.[index];
    if (!before || !removed) return;
    edit((p) =>
      updateDay(p, currentWeek, dayIndex, (d) => ({
        ...d,
        exercises: tidySupersets(d.exercises.filter((_, i) => i !== index)),
      })),
    );
    undoToast(`${removed.exerciseName ?? removed.exerciseId}: quitado`, () =>
      edit((p) =>
        updateDay(p, currentWeek, dayIndex, (d) => ({
          ...d,
          exercises: putBack(d.exercises, before, index).slice(0, MAX_EXERCISES_PER_DAY),
        })),
      ),
    );
  };

  const onSave = (status: 'DRAFT' | 'READY', asCopy = false) => {
    const errors = status === 'READY' ? publishProblems(program) : problems;
    if (errors.length > 0) {
      setSaveError(errors[0]);
      return;
    }
    setSaveError(null);
    onPlace?.({ week: currentWeek, day: targetDay });
    if (publication) {
      void publication
        .publish({ ...program, status: 'READY' })
        .then((published) => {
          if (!published) return;
          draft.clear();
          toast.success('Adaptación publicada');
          navigate(publication.returnTo, { replace: true });
        })
        .catch((error: unknown) =>
          setSaveError(apiErrorMessage(error, 'No se pudo publicar. Conservamos tus cambios.')),
        );
      return;
    }
    save.mutate(
      { ...program, status, ...(asCopy ? { id: null, updatedAt: null } : {}) },
      {
        onSuccess: (saved) => {
          toast.success(status === 'READY' ? 'Listo para asignar' : 'Borrador guardado');
          draft.clear();
          // A week with one session yet is still filed as a week.
          if (saved.id && !single && isSession(program))
            file.mutate({
              ...defaultItem('PROGRAM', saved.id),
              ...filed,
              id: saved.id,
              category: 'WEEK',
            });
          // Another size is another shelf: where it was filed was for the one before.
          else if (saved.id && filed && !asCopy) {
            const size = programCategory(sizeOf(program));
            if (size !== programCategory(sizeOf(initial)) && filed.category !== size)
              file.mutate({ ...filed, category: size });
          }
          if (saved.id && program.id !== saved.id) {
            setCreated(saved);
            navigate(`/entrenador/programas/${saved.id}`, { replace: true });
          }
        },
        onError: (e) =>
          setSaveError(apiErrorMessage(e, 'No se pudo guardar. Conservamos tus cambios.')),
      },
    );
  };

  const currentWeek = Math.min(week, program.weeks);
  const weekDays = program.days
    .filter((d) => d.week === currentWeek)
    .sort((a, b) => a.dayIndex - b.dayIndex);
  const [chosenDay, setChosenDay] = useState<number | null>(place?.day ?? null);
  const [dropDay, setDropDay] = useState<number | null>(null);
  // The panel adds to the day last touched; the week's first session until then.
  const targetDay = weekDays.some((d) => d.dayIndex === chosenDay)
    ? chosenDay
    : (weekDays[0]?.dayIndex ?? null);

  const addTo = (dayIndex: number, exercise: { id: string; name: string }) => {
    const day = findDay(program, currentWeek, dayIndex);
    if (day && day.exercises.length >= MAX_EXERCISES_PER_DAY) {
      toast.error(`Un día admite como máximo ${MAX_EXERCISES_PER_DAY} ejercicios`);
      return;
    }
    edit((p) => {
      const withDay = findDay(p, currentWeek, dayIndex) ? p : addDay(p, currentWeek, dayIndex);
      return updateDay(withDay, currentWeek, dayIndex, (d) => ({
        ...d,
        exercises: [...d.exercises, newExercise(exercise.id, exercise.name)],
      }));
    });
    setChosenDay(dayIndex);
  };
  // Every day, with or without a session, takes exercises dragged from the panel.
  const dropTarget = (dayIndex: number) => ({
    'data-drop': dropDay === dayIndex ? '' : undefined,
    onDragOver: (e: DragEvent) => {
      if (pending || !e.dataTransfer.types.includes(PROGRAM_DRAG_TYPE)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      setDropDay(dayIndex);
    },
    onDragLeave: (e: DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null))
        setDropDay((d) => (d === dayIndex ? null : d));
    },
    onDrop: (e: DragEvent) => {
      const data = e.dataTransfer.getData(PROGRAM_DRAG_TYPE);
      setDropDay(null);
      if (pending || !data) return;
      e.preventDefault();
      const item = JSON.parse(data) as { id?: string; name?: string };
      if (item.id) addTo(dayIndex, { id: item.id, name: item.name ?? item.id });
    },
  });
  const focusSearch = (dayIndex: number) => {
    setChosenDay(dayIndex);
    document
      .querySelector<HTMLInputElement>('.program-ex-panel input[aria-label^="Buscar ejercicio"]')
      ?.focus();
  };
  // Back to the library tab it is in: as it was saved, not as it is being written.
  const tab = SHELF_TAB[programShelf(sizeOf(program.id ? initial : program), filed)];
  const library = `/entrenador/planificacion${tab === 'sesiones' ? '' : `?pestana=${tab}`}`;

  return (
    <div className="fade-in pb-16 program-editor">
      <header
        className={`mb-4 pb-2 border-b border-white/5 flex flex-wrap items-center justify-between gap-3${publication ? ' athlete-bar' : ''}`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to={publication?.returnTo ?? library}
            aria-label={publication ? `Volver al ${who.one}` : 'Volver a la biblioteca'}
            className="btn btn-secondary"
            onClick={async (e) => {
              if (!dirty) return;
              e.preventDefault();
              if (
                await confirmAction({
                  title: 'Salir del editor',
                  description: `Tienes cambios sin guardar.`,
                  confirmLabel: 'Salir del editor',
                })
              ) {
                navigate(publication?.returnTo ?? library);
              }
            }}
          >
            <ArrowLeft size={16} aria-hidden />
          </Link>
          <h1 className="text-2xl font-black text-foreground tracking-tight">
            {publication
              ? 'Adaptar bloque'
              : program.id
                ? `Editar ${sizeName}`
                : `${sizeName === 'bloque' ? 'Nuevo' : 'Nueva'} ${sizeName}`}
          </h1>
        </div>
        <DraftNote
          notice={
            draft.notice?.replace('enviar', 'guardar') ??
            (publication
              ? publication.notice
              : program.id && initial.status !== 'READY'
                ? 'Borrador'
                : null)
          }
          hint={
            dirty && !saveError && problems.length > 0
              ? `${problems[0]}${problems.length > 1 ? ` Y ${problems.length - 1} más.` : ''}`
              : null
          }
          dirty={dirty}
          disabled={pending}
          question="¿Descartar los cambios locales y volver a la versión guardada?"
          onDiscard={() => {
            draft.clear();
            setSaveError(null);
          }}
        />
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn btn-secondary"
            aria-pressed={preview}
            disabled={!!pending}
            onClick={() => setPreview(!preview)}
          >
            {preview ? 'Volver al editor' : 'Vista previa'}
          </button>
          {!publication && (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={
                pending ||
                stale ||
                !program.name.trim() ||
                (!dirty && program.id != null && program.status === 'DRAFT')
              }
              onClick={() => onSave('DRAFT')}
            >
              <Save size={16} aria-hidden /> Guardar borrador
            </button>
          )}
          {!publication && !dirty && program.id && program.status === 'READY' ? (
            <button type="button" className="btn btn-primary" onClick={() => onApply?.(program)}>
              Aplicar a…
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              disabled={
                pending ||
                stale ||
                !program.name.trim() ||
                !program.days.some((day) => day.exercises.length)
              }
              onClick={() => onSave('READY')}
            >
              {publication ? 'Publicar adaptación' : 'Guardar'}
            </button>
          )}
        </div>
      </header>

      {publication && <section className="card mb-3">{publication.controls}</section>}
      {saveError && (
        <p role="alert" className="card mb-3">
          {saveError}
        </p>
      )}
      {stale && !publication && (
        <div role="alert" className="card mb-3">
          <p>
            La versión guardada ha cambiado desde que empezaste este borrador. Puedes conservar tus
            cambios como un programa nuevo o descartarlos para cargar la versión actual.
          </p>
          <button
            type="button"
            className="btn btn-secondary mt-2"
            disabled={pending}
            onClick={() => onSave('DRAFT', true)}
          >
            Guardar como nuevo borrador
          </button>
        </div>
      )}
      {preview ? (
        <ProgramPreview program={program} />
      ) : (
        <fieldset disabled={pending} className="min-w-0">
          <section
            data-single={single ? '' : undefined}
            className="pe-meta card mb-4 grid gap-3 sm:grid-cols-[1fr_8rem]"
          >
            <label className="flex flex-col gap-1">
              <span className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                Nombre
              </span>
              <input
                className={inputClass}
                style={inputStyle}
                maxLength={120}
                value={program.name}
                onChange={(e) =>
                  edit((p) => ({
                    ...p,
                    name: e.target.value,
                    // The athlete reads the session's own name: it follows until it was given another.
                    days:
                      single && (p.days[0].name === p.name || /^Día \d$/.test(p.days[0].name))
                        ? [{ ...p.days[0], name: e.target.value }]
                        : p.days,
                  }))
                }
              />
            </label>
            <label className="flex flex-col gap-1" hidden={single}>
              <span className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                Semanas
              </span>
              <NumberInput
                className={inputClass}
                style={inputStyle}
                min={1}
                max={MAX_WEEKS}
                // «12» goes through «1», which would drop every other week.
                whenLeft
                value={program.weeks}
                onValueChange={async (n) => {
                  const weeks = Math.min(MAX_WEEKS, Math.max(1, Math.round(n)));
                  if (weeks === program.weeks) return;
                  const dropped = program.days.filter((d) => d.week > weeks).length;
                  if (
                    dropped > 0 &&
                    !(await confirmAction({
                      title: 'Reducir semanas',
                      description: `${dropped === 1 ? 'Se borrará 1 día' : `Se borrarán ${dropped} días`} de las semanas que quitas. ¿Seguir?`,
                      confirmLabel: 'Reducir semanas',
                      destructive: true,
                    }))
                  )
                    return;
                  edit((p) => setWeeks(p, weeks));
                }}
              />
            </label>
            {single && program.days[0].name !== program.name && program.name && (
              <label className="flex flex-col gap-1">
                <span className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                  Nombre que ve el {who.one}
                </span>
                <input
                  className={inputClass}
                  style={inputStyle}
                  maxLength={120}
                  value={program.days[0].name}
                  onChange={(e) =>
                    edit((p) => ({ ...p, days: [{ ...p.days[0], name: e.target.value }] }))
                  }
                />
              </label>
            )}
            <label
              className="flex flex-col gap-1 sm:col-span-2"
              hidden={single && (!program.notes || program.notes === program.days[0].notes)}
            >
              <span className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                Notas para el {who.one}
              </span>
              <textarea
                className={inputClass}
                style={inputStyle}
                rows={2}
                maxLength={2000}
                value={program.notes ?? ''}
                onChange={(e) => edit((p) => ({ ...p, notes: e.target.value || null }))}
              />
            </label>
          </section>

          {program.weeks > 1 && (
            <WeekBar
              weeks={program.weeks}
              current={currentWeek}
              onSelect={setWeek}
              hasPercent={weekHasPercent(program, currentWeek)}
              onCopy={async (to, step) => {
                const targets =
                  to === 'all'
                    ? Array.from({ length: program.weeks }, (_, i) => i + 1).filter(
                        // A progression goes forward: the weeks before stay as they are.
                        (w) => (step ? w > currentWeek : w !== currentWeek),
                      )
                    : [to];
                const copied = (p: Program) =>
                  targets.reduce((next, w) => copyWeek(next, currentWeek, w, step), p);
                const many = tooManyDays(copied(program), weekDays.length);
                if (many) {
                  toast.error(many);
                  return;
                }
                const filled = targets.filter((w) => program.days.some((d) => d.week === w));
                if (
                  filled.length &&
                  !(await confirmAction({
                    title:
                      filled.length > 1
                        ? `Sustituir las semanas ${filled.join(', ')}`
                        : `Sustituir la semana ${filled[0]}`,
                    description: `Se copiarán los entrenamientos de la semana ${currentWeek}. Lo que ya hay en ${filled.length > 1 ? 'esas semanas' : `la semana ${filled[0]}`} se sustituirá, incluidas sus cargas y notas. La semana ${currentWeek} se conserva.`,
                    confirmLabel: filled.length > 1 ? 'Sustituir semanas' : 'Sustituir semana',
                    destructive: true,
                  }))
                )
                  return;
                if (!edit(copied)) return;
                if (to === 'all')
                  toast.success(
                    `Semana ${currentWeek} copiada a ${step ? 'las siguientes' : 'todas las demás'}`,
                  );
                else setWeek(to);
              }}
            />
          )}

          {/* The week at a glance: a day is picked here and edited below, one at a time. */}
          <ol className="pe-days" hidden={single} aria-label={`Días de la semana ${currentWeek}`}>
            {WEEKDAY_LABELS.map((label, i) => {
              const dayIndex = i + 1;
              const day = findDay(program, currentWeek, dayIndex);
              const sets = day?.exercises.reduce((n, e) => n + rowsOf(e).length, 0) ?? 0;
              return (
                <li key={dayIndex} className="program-day-drop" {...dropTarget(dayIndex)}>
                  {day ? (
                    <button
                      type="button"
                      className="pe-day"
                      aria-pressed={targetDay === dayIndex}
                      onClick={() => setChosenDay(dayIndex)}
                    >
                      <small>{label.slice(0, 3)}</small>
                      <strong>{day.name || 'Sesión'}</strong>
                      <span>
                        {day.exercises.length} ej · {sets} {sets === 1 ? 'serie' : 'series'}
                      </span>
                      {day.exercises.slice(0, 5).map((exercise, n) => (
                        <span key={n} className="pe-day-ex">
                          <AvoidedMark exerciseId={exercise.exerciseId} />
                          {exercise.exerciseName ?? exercise.exerciseId}
                          <small>{doseText(exercise)}</small>
                        </span>
                      ))}
                      {day.exercises.length > 5 && (
                        <span className="pe-day-ex">+{day.exercises.length - 5}</span>
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="pe-day pe-day-rest"
                      aria-label={`Añadir entrenamiento el ${label.toLowerCase()}`}
                      onClick={() => {
                        edit((p) => addDay(p, currentWeek, dayIndex));
                        setChosenDay(dayIndex);
                      }}
                    >
                      <small>{label.slice(0, 3)}</small>
                      <span>Descanso</span>
                      <Plus size={15} aria-hidden />
                    </button>
                  )}
                </li>
              );
            })}
          </ol>

          <EditedProgram.Provider value={{ program, change: edit, undoToast }}>
            <div className="program-editor-body">
              <div className="flex flex-col gap-3 min-w-0">
                {!weekDays.length && (
                  <p className="pe-empty">
                    Esta semana no tiene sesiones todavía. Añade una desde el día que toque.
                  </p>
                )}
                {single && (
                  <p className="pe-to-week">
                    ¿Son varios días?{' '}
                    <button type="button" onClick={() => setAsWeek(true)}>
                      Convertir en semana
                    </button>
                  </p>
                )}
                {WEEKDAY_LABELS.map((label, i) => {
                  const dayIndex = i + 1;
                  const day = findDay(program, currentWeek, dayIndex);
                  if (!day || dayIndex !== targetDay) return null;
                  return (
                    <div
                      key={dayIndex}
                      className="program-day-drop"
                      data-target={targetDay === dayIndex ? '' : undefined}
                      onPointerDownCapture={() => setChosenDay(dayIndex)}
                      onFocusCapture={() => setChosenDay(dayIndex)}
                      {...dropTarget(dayIndex)}
                    >
                      <DayEditor
                        key={`${currentWeek}-${dayIndex}`}
                        label={label}
                        fold
                        flat
                        single={single}
                        onAddExercise={() => focusSearch(dayIndex)}
                        day={day}
                        weeks={program.weeks}
                        onChange={(change) =>
                          edit((p) => updateDay(p, currentWeek, dayIndex, change))
                        }
                        onRemoveExercise={(index) => removeExercise(dayIndex, index)}
                        onRemove={async () => {
                          if (
                            day.exercises.length > 0 &&
                            !(await confirmAction({
                              title: 'Quitar día de entrenamiento',
                              description: `¿Quitar «${day.name}» y ${day.exercises.length === 1 ? 'su ejercicio' : `sus ${day.exercises.length} ejercicios`}?`,
                              confirmLabel: 'Quitar día',
                              destructive: true,
                            }))
                          )
                            return;
                          edit((p) => removeDay(p, currentWeek, dayIndex));
                        }}
                        onCopy={async (to) => {
                          if (
                            findDay(program, to.week, to.dayIndex) &&
                            !(await confirmAction({
                              title: 'Sustituir entrenamiento',
                              description: `Se copiará «${day.name}» al ${WEEKDAY_LABELS[to.dayIndex - 1].toLowerCase()} de la semana ${to.week}. Se sustituirán los ejercicios, cargas y notas de ese día. El entrenamiento de origen se conserva.`,
                              confirmLabel: 'Sustituir entrenamiento',
                              destructive: true,
                            }))
                          )
                            return;
                          if (edit((p) => copyDay(p, { week: currentWeek, dayIndex }, to)))
                            toast.success(
                              `Copiado a semana ${to.week}, ${WEEKDAY_LABELS[to.dayIndex - 1]}`,
                            );
                        }}
                      />
                    </div>
                  );
                })}
              </div>
              <ProgramExercisePanel
                program={program}
                disabled={!!pending}
                target={{
                  days: weekDays,
                  labels: WEEKDAY_LABELS,
                  dayIndex: targetDay,
                  onTarget: setChosenDay,
                  single,
                }}
                onAdd={(exercise) => addTo(targetDay ?? 1, exercise)}
              />
            </div>
          </EditedProgram.Provider>
        </fieldset>
      )}
    </div>
  );
}
