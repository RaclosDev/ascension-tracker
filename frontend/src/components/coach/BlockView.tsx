import { gridText, withKilos } from '@/lib/coach/prescription';
import { Select } from '@/components/ui/select';
import { SheetForm } from '@/components/ui/sheet-form';
import { useRef, useState, type ReactNode } from 'react';
import { addDays, differenceInCalendarWeeks, format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import toast from 'react-hot-toast';
import { useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage, personName, type CoachClient } from '@/lib/coach/api';
import {
  BLOCK_LENGTHS,
  BLOCK_NAME_MAX,
  WEEK_STATE,
  blockLoad,
  blockProgram,
  publishable,
  useCoachBlock,
  useDeleteBlock,
  usePublishBlock,
  useRepeatWeek,
  useSaveBlock,
  useSetWeekIntent,
  weekState,
} from '@/lib/coach/blocks';
import { assignedProgramQuery, useSaveProgram, WEEKDAY_LABELS } from '@/lib/coach/coachPrograms';
import {
  INTENTS,
  daysAhead,
  shiftWeek,
  useProgramWeeks,
  weekDate,
  withProgram,
  type SavedWeek,
} from '@/lib/coach/weeks';
import { kilosDiff } from '@/lib/coach/weekBoard';
import { usePowerMeets } from '@/lib/coach/powerMeets';
import { confirmAction } from '@/lib/confirmation';
import { SectionSkeleton } from './SectionSkeleton';
import { usePrescribing } from './editor/prescribing';
import '../../styles/coach-block.css';
import { who } from '@/lib/coach/who';
import { isUnavailable } from '@/lib/workout/api';
import { QueryErrorNotice } from '@/components/QueryErrorNotice';
import { OutdatedLoadsNotice } from './OutdatedLoads';

const day = (iso: string, pattern = 'd MMM') => format(parseISO(iso), pattern, { locale: es });
/** "16 – 22 nov": the month is said once unless the week changes it. */
const span = (week: string) => {
  const end = format(addDays(parseISO(week), 6), 'yyyy-MM-dd');
  return `${day(week, week.slice(0, 7) === end.slice(0, 7) ? 'd' : 'd MMM')} – ${day(end)}`;
};
const list = (items: string[]) => new Intl.ListFormat('es', { type: 'conjunction' }).format(items);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

interface Props {
  link: CoachClient;
  /** The switch between preparing, the block and the review. */
  lead: ReactNode;
  /** The week open before coming here: the ones on screen are around it. */
  week: string;
  onOpenWeek: (week: string) => void;
  /** The athlete's training maxes, to show each percentage in kilos. */
  maxes?: Partial<Record<string, number | null>>;
  /** The athlete competes: without it a meet on file says nothing here. */
  powerlifting?: boolean;
}
const NO_MAXES = {};

/** Several weeks of one athlete at a glance: what each holds, how they relate and how the load moves. */
export function BlockView({
  link,
  lead,
  week: opened,
  onOpenWeek,
  maxes = NO_MAXES,
  powerlifting = true,
}: Props) {
  const id = link.linkId;
  const canEdit = link.permissions.editTraining;
  const today = weekDate();
  const meets = usePowerMeets(link.linkId);
  const [range, setRange] = useState<{ from: string; count: number } | null>(null);
  const [panel, setPanel] = useState<'block' | 'library' | null>(null);
  const [repeating, setRepeating] = useState<string | null>(null);
  // The weeks and the load they add up to are two readings of the block: one on screen at a time.
  const [mode, setMode] = useState<'weeks' | 'load'>('weeks');
  const [targets, setTargets] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [start, setStart] = useState('');
  const [length, setLength] = useState(4);
  const fallback = { from: opened, count: 4 };
  const first = useCoachBlock(id, (range ?? fallback).from, (range ?? fallback).count);
  const defined = first.data?.block ?? null;
  // Until the coach moves the range, the athlete's own block decides which weeks are on screen.
  // A block already over gives way to the weeks ahead: they are the ones being planned.
  const running =
    defined &&
    shiftWeek(defined.startWeek, defined.weeks) > opened &&
    (opened === today || defined.startWeek <= opened);
  const shown = range ?? (running ? { from: defined.startWeek, count: defined.weeks } : fallback);
  const block = useCoachBlock(id, shown.from, shown.count);
  // The library keeps the athlete's block whole while any of it is on screen; otherwise, what is.
  const inSight =
    !!defined &&
    defined.startWeek < shiftWeek(shown.from, shown.count) &&
    shiftWeek(defined.startWeek, defined.weeks) > shown.from;
  const saved = inSight ? { from: defined.startWeek, count: defined.weeks } : shown;
  const whole = useCoachBlock(id, saved.from, saved.count);
  const { muscleOf } = usePrescribing();
  const { find: programWeek, loading: loadingAssigned } = useProgramWeeks(
    id,
    link.permissions.training,
  );
  const saveBlock = useSaveBlock(id);
  const deleteBlock = useDeleteBlock(id);
  const publish = usePublishBlock(id);
  const repeat = useRepeatWeek(id);
  const setIntent = useSetWeekIntent(id);
  const saveProgram = useSaveProgram();
  const cache = useQueryClient();
  const asking = useRef(false);

  if (!block.isError && isUnavailable(block))
    return (
      <BlockFrame lead={lead}>
        <QueryErrorNotice retry={() => void block.refetch()} pending />
      </BlockFrame>
    );
  if (block.isPending)
    return <BlockFrame lead={lead}>{<SectionSkeleton label="Cargando bloque…" />}</BlockFrame>;
  if (block.isError)
    return (
      <BlockFrame lead={lead}>
        <p role="alert">
          No se pudo cargar el bloque.{' '}
          <button type="button" className="btn btn-secondary" onClick={() => void block.refetch()}>
            Reintentar
          </button>
        </p>
      </BlockFrame>
    );

  // A week left to its library template holds what the template says, as Planificación shows it.
  const covered = (week: SavedWeek) => withProgram(week, programWeek(week.weekStart)?.program);
  const weeks = block.data.weeks.map(covered);
  const assigned = new Set(
    weeks.filter((week, i) => week !== block.data.weeks[i]).map((week) => week.weekStart),
  );
  // The copy for the library is what the coach sees, assigned template included.
  const wholeWeeks = loadingAssigned ? null : whole.data?.weeks.map(covered);
  const last = shiftWeek(shown.from, shown.count - 1);
  const blockEnd = defined ? shiftWeek(defined.startWeek, defined.weeks - 1) : null;
  const matchesBlock = defined?.startWeek === shown.from && defined.weeks === shown.count;
  // The form edits the block on screen; one that is over and out of sight gives way to a new one.
  const visible =
    !!defined &&
    defined.startWeek <= last &&
    shiftWeek(defined.startWeek, defined.weeks) > shown.from;
  const editing = visible ? defined : null;
  // The ones that show their template hold nothing of their own to publish.
  const ready = publishable(weeks.filter((week) => !assigned.has(week.weekStart)));
  const unfinished = weeks.filter(
    (week) => weekState(week) === 'incomplete' && !assigned.has(week.weekStart),
  );
  const incomplete = unfinished.length;
  const published = weeks.filter(
    (week) => week.publishedVersion != null || assigned.has(week.weekStart),
  ).length;
  // Weeks are numbered from where the block starts, wherever the view starts.
  const offset = defined
    ? Math.round((parseISO(shown.from).getTime() - parseISO(defined.startWeek).getTime()) / 6048e5)
    : 0;
  const number = (index: number) => {
    const n = index + offset + 1;
    return !defined || (n >= 1 && n <= defined.weeks) ? n : null;
  };
  const title = (index: number) => `Semana ${number(index) ?? index + 1}`;
  const starts = [...new Set([visible ? defined.startWeek : null, shown.from])].filter(
    (week): week is string => !!week,
  );
  const end = format(
    addDays(parseISO(shiftWeek(start || shown.from, length - 1)), 6),
    'yyyy-MM-dd',
  );
  const withSessions = block.data.weeks.filter((week) => week.content.program.days.length);
  const load = blockLoad(weeks, muscleOf, (lift) => maxes[lift] ?? null);
  const lengths = [...new Set([...BLOCK_LENGTHS, shown.count])].sort((a, b) => a - b);
  const fail = (fallbackMessage: string) => (error: unknown) =>
    void toast.error(apiErrorMessage(error, fallbackMessage));
  const move = (from: string, count = shown.count) => {
    setRange({ from, count });
    setRepeating(null);
  };
  const open = (next: typeof panel) => {
    setPanel(panel === next ? null : next);
    setStart(editing?.startWeek ?? shown.from);
    setLength(editing?.weeks ?? Math.min(12, Math.max(2, shown.count)));
    setName(
      next === 'block'
        ? (editing?.name ?? '')
        : ((inSight && defined.name) || `Bloque de ${personName(link.client)}`).slice(
            0,
            BLOCK_NAME_MAX,
          ),
    );
  };

  /** The kilos of what the athlete already has that change with it, for another training max. */
  const kilosMoved = async () => {
    try {
      const changes = await Promise.all(
        ready.map(async ({ weekStart, assignmentId, content }) => {
          const has = assignmentId
            ? await cache.fetchQuery({
                ...assignedProgramQuery(id, assignmentId),
                networkMode: 'always',
              })
            : programWeek(weekStart)?.program;
          return {
            before: daysAhead(weekStart, has?.days ?? []),
            after: daysAhead(weekStart, content.program.days),
          };
        }),
      );
      return kilosDiff(changes, (lift) => maxes[lift] ?? null);
    } catch {
      return [];
    }
  };
  const publishAll = async () => {
    if (asking.current) return;
    asking.current = true;
    const kilos = await kilosMoved();
    const accepted = await confirmAction({
      title: `Publicar ${plural(ready.length, 'semana', 'semanas')}`,
      description: `${personName(link.client)} verá ${ready.length === 1 ? 'la semana' : 'las semanas'} del ${list(
        ready.map((week) => day(week.weekStart)),
      )} en cuanto ${ready.length === 1 ? 'la' : 'las'} publiques.${
        incomplete
          ? ` No se ${incomplete === 1 ? 'publica la semana' : 'publican las semanas'} del ${list(
              unfinished.map((week) => day(week.weekStart)),
            )}: ${incomplete === 1 ? 'tiene' : 'tienen'} sesiones sin ejercicios.`
          : ''
      }${kilos.length ? `\n\n${kilos.join('\n')}` : ''}`,
      confirmLabel: 'Publicar',
      enterAccepts: true,
    }).finally(() => {
      asking.current = false;
    });
    if (!accepted) return;
    publish.mutate(ready, {
      onSuccess: () =>
        toast.success(`${plural(ready.length, 'semana publicada', 'semanas publicadas')}`),
      onError: fail('No se pudieron publicar las semanas. No se ha publicado ninguna.'),
    });
  };

  const removeBlock = async () => {
    const accepted = await confirmAction({
      title: 'Quitar el bloque',
      description: `«${defined?.name}» deja de existir como bloque: se quitan su nombre y las preguntas de fin de bloque. Las semanas y sus sesiones siguen como están.`,
      confirmLabel: 'Quitar bloque',
    });
    if (!accepted) return;
    deleteBlock.mutate(undefined, {
      onSuccess: () => {
        toast.success('Bloque quitado. Las semanas siguen como estaban.');
        setPanel(null);
      },
      onError: fail('No se pudo quitar el bloque.'),
    });
  };

  // A peaking is planned backwards from the meet: how far it is, on the block and on its week.
  const upcoming = (meets.data ?? [])
    .filter((m) => !m.content.archived && m.content.date >= format(new Date(), 'yyyy-MM-dd'))
    .sort((a, b) => a.content.date.localeCompare(b.content.date));
  const meet = upcoming[0];
  const meetWeeks = upcoming.map((m) => weekDate(new Date(`${m.content.date}T12:00:00`)));
  const meetWeek = meetWeeks[0] ?? null;
  const weeksToMeet = meetWeek
    ? differenceInCalendarWeeks(parseISO(meetWeek), parseISO(today), { weekStartsOn: 1 })
    : null;
  const meetLabel = meet
    ? `${meet.content.name || 'la competición'} (${day(meet.content.date)})`
    : '';

  const startRepeat = (week: SavedWeek) => {
    setRepeating(repeating === week.weekStart ? null : week.weekStart);
    setTargets([]);
  };

  const head = (
    <header className="block-head">
      <div className="block-head-title">
        <h3>{matchesBlock && defined ? defined.name : 'Varias semanas'}</h3>
        <p>
          {day(shown.from)} – {day(format(addDays(parseISO(last), 6), 'yyyy-MM-dd'), 'd MMM yyyy')}
          {defined && !matchesBlock && (
            <>
              {' · '}
              <button
                type="button"
                className="block-link"
                onClick={() => move(defined.startWeek, defined.weeks)}
              >
                Volver a «{defined.name}»
              </button>
            </>
          )}
        </p>
        {powerlifting && meet && weeksToMeet != null && (
          <p className="block-meet" title={meetLabel}>
            {weeksToMeet === 0
              ? 'Compite esta semana'
              : `Compite en ${plural(weeksToMeet, 'semana', 'semanas')}`}
          </p>
        )}
      </div>
      <div className="block-range">
        <button
          type="button"
          className="btn btn-secondary"
          aria-label="Empezar una semana antes"
          onClick={() => move(shiftWeek(shown.from, -1))}
        >
          <ChevronLeft size={16} aria-hidden />
        </button>
        <label>
          <span className="sr-only">Semanas a la vista</span>
          <Select
            className="form-input min-h-11"
            value={shown.count}
            onChange={(event) => move(shown.from, Number(event.target.value))}
          >
            {lengths.map((length) => (
              <option key={length} value={length}>
                {length} semanas
              </option>
            ))}
          </Select>
        </label>
        <button
          type="button"
          className="btn btn-secondary"
          aria-label="Empezar una semana después"
          disabled={last >= shiftWeek(today, 52)}
          onClick={() => move(shiftWeek(shown.from, 1))}
        >
          <ChevronRight size={16} aria-hidden />
        </button>
      </div>
    </header>
  );
  // The weeks just asked for have not come: the ones before would pass for them under these dates.
  if (block.isPlaceholderData && block.fetchStatus === 'paused')
    return (
      <BlockFrame lead={lead}>
        {head}
        <QueryErrorNotice retry={() => void block.refetch()} pending />
      </BlockFrame>
    );

  return (
    <BlockFrame lead={lead}>
      {head}
      <OutdatedLoadsNotice
        linkId={id}
        weeks={weeks.map((week) => week.weekStart)}
        canEdit={canEdit}
      />

      {load.groups.length > 0 && (
        <div className="block-modes" role="group" aria-label="Qué ver del bloque">
          <button type="button" aria-pressed={mode === 'weeks'} onClick={() => setMode('weeks')}>
            Semanas
          </button>
          <button type="button" aria-pressed={mode === 'load'} onClick={() => setMode('load')}>
            Series por músculo
          </button>
        </div>
      )}

      {canEdit && (
        <div className="block-actions">
          {ready.length ? (
            <button
              type="button"
              className="btn btn-primary"
              disabled={publish.isPending}
              onClick={() => void publishAll()}
            >
              Publicar {plural(ready.length, 'semana', 'semanas')}
            </button>
          ) : published ? (
            <p className="block-uptodate" role="status">
              {published === weeks.length ? (
                <>
                  <Check size={16} aria-hidden /> Todo publicado
                </>
              ) : (
                `${published} de ${weeks.length} publicadas`
              )}
            </p>
          ) : null}
          {(visible || !running) && (
            <button
              type="button"
              className="btn btn-secondary"
              aria-expanded={panel === 'block'}
              onClick={() => open('block')}
            >
              {editing ? 'Editar bloque' : 'Definir bloque'}
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            aria-expanded={panel === 'library'}
            disabled={!withSessions.length}
            onClick={() => open('library')}
          >
            Guardar en biblioteca
          </button>
        </div>
      )}

      {panel === 'block' && (
        <SheetForm
          className="block-panel"
          onClose={() => setPanel(null)}
          onSubmit={(event) => {
            event.preventDefault();
            saveBlock.mutate(
              { name: name.trim(), startWeek: start, weeks: length },
              {
                onSuccess: () => {
                  toast.success('Bloque guardado');
                  setPanel(null);
                },
                onError: fail('No se pudo guardar el bloque.'),
              },
            );
          }}
        >
          <label>
            Nombre del bloque
            <input
              className="form-input min-h-11"
              value={name}
              maxLength={BLOCK_NAME_MAX}
              required
              placeholder="Fuerza base, Volumen de otoño…"
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <div className="block-panel-span">
            <label>
              Empieza la semana del
              <Select
                className="form-input min-h-11"
                value={start}
                disabled={starts.length < 2}
                onChange={(event) => setStart(event.target.value)}
              >
                {starts.map((week) => (
                  <option key={week} value={week}>
                    {day(week, 'd MMM yyyy')}
                  </option>
                ))}
              </Select>
            </label>
            <label>
              Duración
              <Select
                className="form-input min-h-11"
                value={length}
                onChange={(event) => setLength(Number(event.target.value))}
              >
                {Array.from({ length: 11 }, (_, index) => index + 2).map((count) => (
                  <option key={count} value={count}>
                    {count} semanas
                  </option>
                ))}
              </Select>
            </label>
          </div>
          <p>Termina el {day(end, 'd MMM yyyy')}</p>
          <div className="block-panel-actions">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={!name.trim() || saveBlock.isPending}
            >
              {editing ? 'Guardar cambios' : 'Guardar bloque'}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setPanel(null)}>
              Cancelar
            </button>
            {editing && (
              <button
                type="button"
                className="block-link block-remove"
                disabled={deleteBlock.isPending}
                onClick={() => void removeBlock()}
              >
                Quitar bloque
              </button>
            )}
          </div>
        </SheetForm>
      )}

      {panel === 'library' && (
        <SheetForm
          className="block-panel"
          onClose={() => setPanel(null)}
          onSubmit={(event) => {
            event.preventDefault();
            if (!wholeWeeks) return;
            saveProgram.mutate(blockProgram(name.trim(), wholeWeeks), {
              onSuccess: () => {
                toast.success(
                  `Guardado en Biblioteca › Bloques. Desde allí puedes aplicarlo a otro ${who.one}.`,
                );
                setPanel(null);
              },
              onError: fail('No se pudo guardar en la biblioteca.'),
            });
          }}
        >
          <label>
            Nombre en la biblioteca
            <input
              className="form-input min-h-11"
              value={name}
              maxLength={BLOCK_NAME_MAX}
              required
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <p>
            <strong>
              {plural(saved.count, 'semana', 'semanas')}, del {day(saved.from)} al{' '}
              {day(
                format(addDays(parseISO(shiftWeek(saved.from, saved.count - 1)), 6), 'yyyy-MM-dd'),
              )}
              {wholeWeeks &&
                `, ${plural(
                  wholeWeeks.reduce((sum, week) => sum + week.content.program.days.length, 0),
                  'sesión',
                  'sesiones',
                )}`}
            </strong>
          </p>
          <div className="block-panel-actions">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={!name.trim() || saveProgram.isPending || !wholeWeeks}
            >
              Guardar copia
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setPanel(null)}>
              Cancelar
            </button>
          </div>
        </SheetForm>
      )}

      <ol className="block-weeks" hidden={mode === 'load' && load.groups.length > 0}>
        {weeks.map((week, index) => {
          const fromTemplate = assigned.has(week.weekStart);
          const state = fromTemplate
            ? 'published'
            : weekState(week, today, !!programWeek(week.weekStart)?.program.days.length);
          const editable = canEdit && week.weekStart >= today;
          const followers = weeks.filter((other) => other.linkedFrom === week.weekStart).length;
          const sessions = week.content.program.days;
          const hollow = sessions.filter((session) => !session.exercises.length);
          const when = `la semana del ${day(week.weekStart)}`;
          const options = weeks.filter(
            (other) => other.weekStart >= today && other.weekStart !== week.weekStart,
          );
          return (
            <li key={week.weekStart} className="block-week" data-state={state}>
              <div className="block-week-head">
                <button
                  type="button"
                  className="block-week-open"
                  onClick={() => onOpenWeek(week.weekStart)}
                >
                  <strong>{title(index)}</strong>
                  <span>{span(week.weekStart)}</span>
                </button>
                <p className="block-week-state">
                  <span data-state={state}>
                    {fromTemplate ? WEEK_STATE.published : WEEK_STATE[state]}
                  </span>
                  {week.weekStart === today && <span>Esta semana</span>}
                  {week.weekStart === blockEnd && <span>Fin de bloque</span>}
                  {meetWeeks.includes(week.weekStart) && <span data-state="meet">Competición</span>}
                </p>
              </div>
              <label className="block-week-intent">
                <span>
                  Tipo de semana<span className="sr-only"> · {when}</span>
                </span>
                {!editable || fromTemplate ? (
                  <b className="block-week-fixed">{INTENTS[week.content.intent]}</b>
                ) : (
                  <Select
                    className="form-input min-h-11"
                    value={week.content.intent}
                    disabled={setIntent.isPending}
                    onChange={(event) =>
                      setIntent.mutate(
                        { week, intent: event.target.value as keyof typeof INTENTS },
                        {
                          onSuccess: () => toast.success('Tipo de semana guardado'),
                          onError: fail('No se pudo cambiar el tipo de semana.'),
                        },
                      )
                    }
                  >
                    {Object.entries(INTENTS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                )}
              </label>
              {sessions.length ? (
                <ul className="block-days" aria-label={`Sesiones de ${when}`}>
                  {WEEKDAY_LABELS.map((label, weekday) => {
                    const session = sessions.find((item) => item.dayIndex === weekday + 1);
                    return (
                      <li key={label} data-empty={session ? undefined : ''}>
                        <span>{label.slice(0, 3)}</span>
                        {session ? (
                          <>
                            <strong>{session.name || 'Sesión'}</strong>
                            {/* The first lift carries the block: its sets and load week after week are the progression. */}
                            {session.exercises[0] && (
                              <small className="block-day-lead">
                                <b>
                                  {session.exercises[0].exerciseName ??
                                    session.exercises[0].exerciseId}
                                </b>
                                {gridText(withKilos(session.exercises[0], maxes)) || 'Sin pautar'}
                              </small>
                            )}
                            <small>
                              {session.exercises.length > 1
                                ? `+${session.exercises.length - 1}`
                                : session.exercises.length === 0
                                  ? 'Sin ejercicios'
                                  : ''}
                            </small>
                          </>
                        ) : (
                          <small aria-label="Sin sesión">—</small>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="block-days-empty">
                  {state === 'emptied'
                    ? `Vaciada: tu ${who.one} la sigue viendo hasta que la retires.`
                    : week.weekStart < today
                      ? 'No se preparó esta semana.'
                      : 'Sin sesiones todavía.'}
                </p>
              )}
              <div className="block-week-foot">
                {state === 'incomplete' && (
                  <p>
                    {hollow.length
                      ? `Falta: ${list(hollow.map((session) => session.name || 'Sesión'))} sin ejercicios.`
                      : 'Le falta algo para poder publicarla: ábrela para verlo.'}
                  </p>
                )}
                {week.linkedFrom && <p>Repite la semana del {day(week.linkedFrom)}</p>}
                {followers > 0 && (
                  <p>{plural(followers, 'semana la repite', 'semanas la repiten')}</p>
                )}
                <div className="block-week-actions">
                  <button
                    type="button"
                    className="block-link"
                    aria-label={`${week.weekStart < today ? 'Revisar' : sessions.length || state === 'emptied' ? 'Abrir' : 'Preparar'} ${when}`}
                    onClick={() => onOpenWeek(week.weekStart)}
                  >
                    {week.weekStart < today
                      ? 'Revisar'
                      : sessions.length || state === 'emptied'
                        ? 'Abrir'
                        : 'Preparar'}
                  </button>
                  {canEdit &&
                    week.version > 0 &&
                    !fromTemplate &&
                    sessions.length > 0 &&
                    options.length > 0 && (
                      <button
                        type="button"
                        className="block-link"
                        aria-expanded={repeating === week.weekStart}
                        onClick={() => startRepeat(week)}
                      >
                        Repetir en…
                      </button>
                    )}
                </div>
              </div>
              {repeating === week.weekStart && (
                <SheetForm
                  className="block-panel block-repeat"
                  onClose={() => setRepeating(null)}
                  onSubmit={(event) => {
                    event.preventDefault();
                    repeat.mutate(
                      {
                        source: week.weekStart,
                        targets: weeks.filter((other) => targets.includes(other.weekStart)),
                      },
                      {
                        onSuccess: () => {
                          toast.success(
                            `Repetida en ${plural(targets.length, 'semana', 'semanas')}`,
                          );
                          setRepeating(null);
                        },
                        onError: fail('No se pudo repetir la semana.'),
                      },
                    );
                  }}
                >
                  <fieldset>
                    <legend>Repetir las sesiones de {when} en</legend>
                    {options.map((other) => {
                      const count = other.content.program.days.length;
                      return (
                        <label key={other.weekStart}>
                          <input
                            type="checkbox"
                            checked={targets.includes(other.weekStart)}
                            onChange={(event) =>
                              setTargets(
                                event.target.checked
                                  ? [...targets, other.weekStart]
                                  : targets.filter((target) => target !== other.weekStart),
                              )
                            }
                          />
                          <span>
                            {title(weeks.indexOf(other))} · {span(other.weekStart)}
                            {count > 0 && (
                              <small> · sustituye sus {plural(count, 'sesión', 'sesiones')}</small>
                            )}
                            {other.publishedVersion != null && count > 0 && (
                              <small>
                                {' '}
                                · ya publicada: el {who.one} no verá el cambio hasta que la
                                publiques
                              </small>
                            )}
                            {other.linkedFrom && (
                              <small> · deja de repetir la del {day(other.linkedFrom)}</small>
                            )}
                          </span>
                        </label>
                      );
                    })}
                  </fieldset>
                  <p>
                    Cada semana conserva su tipo y sus notas, y queda como borrador hasta que la
                    publiques. Si después cambias esta semana, las que la repiten cambian con ella.
                  </p>
                  <div className="block-panel-actions">
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={!targets.length || repeat.isPending}
                    >
                      {repeat.isPending
                        ? `Copiando en ${plural(targets.length, 'semana', 'semanas')}…`
                        : targets.length
                          ? `Repetir en ${plural(targets.length, 'semana', 'semanas')}`
                          : 'Elige semanas'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={repeat.isPending}
                      onClick={() => setRepeating(null)}
                    >
                      Cancelar
                    </button>
                  </div>
                </SheetForm>
              )}
            </li>
          );
        })}
      </ol>

      {load.groups.length > 0 && (
        <section className="block-load" aria-labelledby="block-load-title" hidden={mode !== 'load'}>
          <h3 id="block-load-title">Series por grupo muscular y semana</h3>
          <p>Cuanto más marcada la celda, más series de ese grupo en esa semana.</p>
          <div className="block-load-scroll">
            <table aria-labelledby="block-load-title">
              <thead>
                <tr>
                  <th scope="col">Grupo</th>
                  {weeks.map((week, index) => (
                    <th scope="col" key={week.weekStart}>
                      {number(index) ? `S${number(index)}` : null}
                      <small>{day(week.weekStart, 'd/M')}</small>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {load.groups.map((group) => (
                  <tr key={group.id}>
                    <th scope="row">{group.label}</th>
                    {group.sets.map((sets, index) => (
                      <td
                        key={weeks[index].weekStart}
                        style={{ '--heat': sets / load.max } as React.CSSProperties}
                      >
                        {sets || <span aria-label="0">·</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">Series totales</th>
                  {load.weeks.map((week, index) => (
                    <td key={weeks[index].weekStart}>{week.sets || '·'}</td>
                  ))}
                </tr>
                <tr className="block-load-tonnage">
                  <th scope="row">Tonelaje estimado (kg)</th>
                  {load.weeks.map((week, index) => (
                    <td
                      key={weeks[index].weekStart}
                      title={week.sets && !week.tonnage ? 'Faltan cargas por poner' : undefined}
                    >
                      {week.tonnage
                        ? String(Math.round(week.tonnage)).replace(/\B(?=(\d{3})+$)/g, '.')
                        : week.sets
                          ? 'faltan cargas'
                          : '·'}
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}
    </BlockFrame>
  );
}

function BlockFrame({ lead, children }: { lead: ReactNode; children: ReactNode }) {
  return (
    <section className="block-view" aria-label="Bloque">
      {lead}
      {children}
    </section>
  );
}
