import { useWarmCode } from '../hooks/use-warm-code';
import { athleteEntry } from '../utils/routePreload';
import { useEffect, useState, useSyncExternalStore, type HTMLAttributes } from 'react';
import { useShowsTraining } from '@/lib/coach/terms';
import { Link, useNavigate } from 'react-router-dom';
import { useCoachFilters } from '../lib/coach/useCoachFilters';
import { keepWalk } from '../lib/coach/rosterWalk';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Check,
  Clock3,
  Hourglass,
  MessageSquareReply,
  Search,
} from 'lucide-react';
import { personName } from '../lib/coach/api';
import { alertHref, clientTasks, taskHref } from '../lib/coach/tasks';
import { alertSignals, reasonStep, reasonText } from '../lib/coach/weekReview';
import { SERVICE_LABELS } from '../lib/coach/setup';
import {
  activityText,
  clientHref,
  useCoachRoster,
  NEXT_WEEK,
  weekPending,
  type CoachRow,
} from '../lib/coach/workspace';
import {
  CoachPageHeader,
  CoachWorkspace,
  InviteClientButton,
} from '../components/coach/CoachWorkspace';
import { PendingInvitations } from '../components/coach/CoachInvitations';
import { useFormerClients } from '../lib/coach/api';
import { QueryErrorNotice } from '../components/QueryErrorNotice';
import { matchesText } from '../utils/searchHelper';
import { ClientAvatar } from '../components/coach/ClientAvatar';
import { RosterWeek } from '../components/coach/RosterWeek';
import { SortHead } from '../components/coach/SortHead';
import { RosterInspector } from '../components/coach/RosterInspector';
import { useClientTerm } from '../lib/coach/terms';
import { SegmentedControl } from '../components/ui/segmented-control';
import '../styles/coach-roster.css';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { who } from '@/lib/coach/who';
import { WriteToClient } from '../components/coach/RosterWeek';
import { isUnavailable } from '@/lib/workout/api';

interface Filter {
  value: string;
  label: string;
  matches: (row: CoachRow) => boolean;
}
const trains = ({ link }: CoachRow) =>
  link.permissions.training && link.setup?.services.training !== false;
const ALL: Filter = {
  value: '',
  get label() {
    return `Todos los ${who.many}`;
  },
  matches: () => true,
};
const STATE_FILTERS: Filter[] = [
  {
    value: 'tasks',
    label: 'Con pendientes',
    matches: (r) => clientTasks(r).some((t) => t.owner === 'coach') || weekPending(r),
  },
  { value: 'nextWeek', label: 'Semana por preparar', matches: weekPending },
  {
    value: 'checkin',
    label: 'Seguimientos por responder',
    matches: (r) => (r.status?.pendingReplies ?? 0) > 0,
  },
  {
    value: 'waiting',
    get label() {
      return `Esperando al ${who.one}`;
    },
    matches: (r) => clientTasks(r).some((t) => t.owner === 'client'),
  },
  {
    value: 'attention',
    label: 'Con alertas',
    matches: (r) => alertSignals(r.review).length > 0,
  },
  {
    value: 'noProgram',
    label: 'Sin plantilla',
    matches: (r) => !!r.status?.signals.some((s) => s.reason === 'NO_PROGRAM'),
  },
  { value: 'setup', label: 'Incorporación', matches: (r) => !r.link.setup?.reviewed },
  { value: 'paused', label: 'En pausa', matches: (r) => !!r.link.followup?.schedule.paused },
];
const SERVICE_FILTERS: Filter[] = Object.entries(SERVICE_LABELS).map(([key, label]) => ({
  value: `servicio-${key}`,
  label,
  matches: (r) =>
    Object.entries(r.link.setup?.services ?? {}).some(([name, active]) => name === key && active),
}));
const FILTERS = [ALL, ...STATE_FILTERS, ...SERVICE_FILTERS];

/** What the list can be ordered by: the page's own priority, or any column of the table. */
const WEEK_RANK = { MISSING: 0, DRAFT: 1, CHANGED: 2, SCHEDULED: 3 } as const;
const checkinRank = ({ status }: CoachRow) =>
  !status
    ? 4
    : status.pendingReplies > 0
      ? 0
      : status.signals.some((signal) => signal.reason === 'CHECKIN_MISSING')
        ? 1
        : status.lastCheckin
          ? 2
          : 3;
const SORTS: {
  value: string;
  label: string;
  compare?: (a: CoachRow, b: CoachRow) => number;
  /** Nothing to order them by: last both ways. */
  blank?: (row: CoachRow) => boolean;
}[] = [
  { value: 'priority', label: 'Prioridad' },
  {
    value: 'name',
    label: 'Nombre',
    compare: (a, b) => personName(a.link.client).localeCompare(personName(b.link.client), 'es'),
  },
  {
    value: 'week',
    label: 'Semana siguiente',
    blank: (row) => !trains(row) || !row.status?.nextWeekStatus,
    compare: (a, b) =>
      WEEK_RANK[a.status?.nextWeekStatus ?? 'MISSING'] -
      WEEK_RANK[b.status?.nextWeekStatus ?? 'MISSING'],
  },
  {
    value: 'activity',
    label: 'Último registro',
    blank: (row) => !row.status?.lastActivity,
    compare: (a, b) => (a.status?.lastActivity ?? '').localeCompare(b.status?.lastActivity ?? ''),
  },
  {
    // Whoever lost most first.
    value: 'weight',
    label: 'Cambio de peso',
    blank: (row) => !row.link.permissions.body || row.status?.weightChange == null,
    compare: (a, b) => (a.status?.weightChange ?? 0) - (b.status?.weightChange ?? 0),
  },
  {
    value: 'checkin',
    label: 'Último seguimiento',
    blank: (row) => checkinRank(row) > 2,
    compare: (a, b) =>
      checkinRank(a) - checkinRank(b) ||
      (a.status?.lastCheckin ?? '').localeCompare(b.status?.lastCheckin ?? ''),
  },
  {
    value: 'recent',
    label: 'Altas recientes',
    compare: (a, b) => b.link.since.localeCompare(a.link.since),
  },
];

/** The four questions a coach opens this page with; each count filters the list. */
const GLANCE = [
  {
    filter: 'checkin',
    title: 'Por responder',
    caption: 'seguimientos esperando tu respuesta',
    icon: MessageSquareReply,
  },
  {
    filter: 'nextWeek',
    title: 'Semanas por preparar',
    caption: 'sin publicar para la semana que viene',
    icon: CalendarClock,
  },
  {
    filter: 'attention',
    title: 'Con alertas',
    caption: 'algo se sale de lo normal',
    icon: AlertTriangle,
  },
  {
    filter: 'waiting',
    get title() {
      return `Esperando al ${who.one}`;
    },
    caption: 'les toca a ellos mover ficha',
    icon: Hourglass,
  },
];

export default function CoachClientsPage() {
  useWarmCode(athleteEntry);
  return (
    <CoachWorkspace>
      <Clients />
    </CoachWorkspace>
  );
}

function Clients() {
  const showsTraining = useShowsTraining();
  const { clients, status, rows, ready, orderPending, alertsReady } = useCoachRoster();
  const known = (f: Filter) => (f.value === 'attention' ? alertsReady : ready);
  const { params, update, clear } = useCoachFilters();
  const filter = FILTERS.find((f) => f.value === params.get('filtro')) ?? ALL;
  const search = params.get('q') ?? '';
  const sort = SORTS.find((s) => s.value === params.get('orden')) ?? SORTS[0];
  const reversed = params.get('sentido') === 'desc';
  const visible = rows.filter(
    (r) => filter.matches(r) && matchesText(personName(r.link.client), search),
  );
  const holding = sort.compare ? !ready && status.isPending : orderPending;
  const { compare, blank } = sort;
  if (compare)
    visible.sort(
      (a, b) =>
        Number(!!blank?.(a)) - Number(!!blank?.(b)) || (reversed ? compare(b, a) : compare(a, b)),
    );
  else if (reversed) visible.reverse();
  /** A column head orders by its column; pressed again, it turns the order round. */
  const column = (value: string, label: string) => {
    const active = sort.value === value;
    return (
      <SortHead
        label={label}
        active={active}
        reversed={reversed}
        onSort={() => {
          update('orden', value);
          update('sentido', active && !reversed ? 'desc' : '');
        }}
      />
    );
  };
  const navigate = useNavigate();
  // The list that is walked with the keyboard and keeps one row picked is the desktop look's:
  // the paper one stays a plain table, as it always was.
  const roomForPanel = useWide();
  const weekView = params.get('vista') === 'semana';
  const [selected, setSelected] = useState<string | null>(null);
  const picked = visible.find((row) => row.link.linkId === selected) ?? visible[0];
  const term = useClientTerm();
  /** One row is the list's stop for Tab; the arrows walk the rest and Enter opens the athlete. */
  const listRow = (row: CoachRow): HTMLAttributes<HTMLTableRowElement> =>
    ({
      'data-selected': row === picked || undefined,
      'aria-current': row === picked ? 'true' : undefined,
      tabIndex: row === picked ? 0 : -1,
      onClick: () => setSelected(row.link.linkId),
      onFocus: (event) => {
        if (event.target === event.currentTarget) setSelected(row.link.linkId);
      },
      onDoubleClick: (event) => {
        if ((event.target as Element).closest('a, button') || window.getSelection()?.toString())
          return;
        navigate(href(row.link.linkId));
      },
      onKeyDown: (event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === 'Enter') {
          navigate(href(row.link.linkId));
          return;
        }
        const rows = event.currentTarget.parentElement?.children;
        const next =
          event.key === 'ArrowDown'
            ? event.currentTarget.nextElementSibling
            : event.key === 'ArrowUp'
              ? event.currentTarget.previousElementSibling
              : event.key === 'Home'
                ? rows?.[0]
                : event.key === 'End'
                  ? rows?.[rows.length - 1]
                  : null;
        if (!(next instanceof HTMLElement)) return;
        event.preventDefault();
        next.focus();
      },
    }) as HTMLAttributes<HTMLTableRowElement>;
  const listQuery = params.toString();
  const onScreen = holding || weekView ? '' : visible.map((row) => row.link.linkId).join(' ');
  useEffect(() => {
    if (onScreen) keepWalk(listQuery, onScreen.split(' '));
  }, [listQuery, onScreen]);
  const href = (linkId: string, section?: string) =>
    `${clientHref(linkId, section)}${section ? '&' : '?'}lista=${encodeURIComponent(listQuery)}`;
  const registerHref = (linkId: string) =>
    `/entrenador/atletas/${encodeURIComponent(linkId)}/registro?${new URLSearchParams({ lista: listQuery })}`;
  const count = (f: Filter) => (f === ALL || known(f) ? ` (${rows.filter(f.matches).length})` : '');
  /** Everybody again, without leaving the view or the week at hand. */
  const showAll = () => {
    if (!weekView) return clear();
    update('q', '');
    update('filtro', '');
  };
  // Shared by the two views: the same search and the same filter, whichever is open.
  const toolbar = (
    <>
      <div className="coach-list-controls coach-roster-toolbar">
        <label className="coach-search">
          <Search size={18} aria-hidden />
          <span className="sr-only">Buscar {who.one}</span>
          <input
            type="search"
            placeholder="Buscar por nombre"
            value={search}
            onChange={(e) => update('q', e.target.value)}
          />
        </label>
        <label className="coach-sort">
          <span>Mostrar</span>
          <select
            aria-label={`Filtrar ${who.many}`}
            data-tour="roster-filter"
            value={filter.value}
            onChange={(e) => update('filtro', e.target.value)}
          >
            <option value="">
              {ALL.label}
              {count(ALL)}
            </option>
            <optgroup label="Por estado">
              {STATE_FILTERS.filter(
                (f) => showsTraining || (f.value !== 'nextWeek' && f.value !== 'noProgram'),
              ).map((f) => (
                <option key={f.value} value={f.value} disabled={!known(f)}>
                  {f.label}
                  {count(f)}
                </option>
              ))}
            </optgroup>
            <optgroup label="Por servicio">
              {SERVICE_FILTERS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                  {count(f)}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        {/* The week has its own order, by its columns. */}
        {!weekView && (
          <label className="coach-sort">
            <span>Ordenar</span>
            <Select
              value={sort.value}
              onChange={(e) => {
                update('orden', e.target.value);
                update('sentido', '');
              }}
            >
              {SORTS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </Select>
          </label>
        )}
      </div>
      {(status.isError || isUnavailable(status)) && (
        <QueryErrorNotice retry={() => void status.refetch()} pending={status.isFetching} />
      )}
      {/* Loading is announced, not drawn: a line here pushed the table down when it went away. */}
      {!ready && status.isLoading && (
        <p role="status" className="sr-only">
          Cargando seguimiento…
        </p>
      )}
      {!ready && !status.isError && !status.isPending && (
        <p role="status">El seguimiento de algunos {who.many} no está disponible.</p>
      )}
      {filter.value === 'noProgram' && (
        <p className="coach-description">
          {who.Many} con servicio de entrenamiento acordado, permiso para pautarlo y sin programa
          activo.
        </p>
      )}
    </>
  );
  const unknown = !known(filter) && STATE_FILTERS.includes(filter) && (
    <p>
      Espera a que cargue el seguimiento o{' '}
      <button type="button" className="coach-text-button" onClick={() => update('filtro', '')}>
        ver todos los {who.many}
      </button>
      .
    </p>
  );
  // A small sentence that repeats what was looked for, not a headline.
  const none = visible.length === 0 && (
    <div className="card coach-empty-inline">
      <p>
        {search.trim()
          ? `Ningún ${who.one} coincide con «${search.trim()}»${filter !== ALL ? ' en este filtro' : ''}.`
          : `No hay ${who.many} en este filtro.`}
      </p>
      <button type="button" className="btn btn-secondary" onClick={showAll}>
        {search.trim() && filter === ALL ? 'Limpiar búsqueda' : 'Limpiar filtros'}
      </button>
    </div>
  );

  return (
    <>
      <CoachPageHeader title={term.Many}>
        {(clients.isPending || rows.length > 0) && (
          <SegmentedControl
            className="roster-view-toggle"
            value={weekView ? 'week' : 'list'}
            onChange={(value) => update('vista', value === 'week' ? 'semana' : '')}
            options={[
              { value: 'list', label: 'Lista' },
              { value: 'week', label: 'Semana' },
            ]}
          />
        )}
        <InviteClientButton />
      </CoachPageHeader>
      {clients.isError || isUnavailable(clients) ? (
        <QueryErrorNotice retry={() => void clients.refetch()} pending={clients.isFetching} />
      ) : clients.isPending ? (
        <RosterSkeleton showsTraining={showsTraining} />
      ) : rows.length === 0 ? (
        <section className="card coach-empty-inline">
          <h2>Aún no tienes {who.many}</h2>
          <p>Invita a tu primer {who.one} para empezar a trabajar juntos.</p>
        </section>
      ) : weekView ? (
        <>
          {toolbar}
          <RosterWeek
            clients={visible.map((r) => r.link)}
            everyone={rows.map((r) => r.link.linkId)}
            instead={unknown || none}
            statuses={new Map(rows.map((r) => [r.link.linkId, r.status]))}
            href={href}
          />
        </>
      ) : (
        <>
          {/* The tiles hold their place while the status loads: the list below does not drop. */}
          {
            <ul className="roster-glance" aria-label={`Resumen de ${who.many}`} aria-busy={!ready}>
              {GLANCE.filter((g) => showsTraining || g.filter !== 'nextWeek').map(
                ({ filter: value, title, caption, icon: Icon }) => {
                  const f = FILTERS.find((x) => x.value === value) ?? ALL;
                  const n = rows.filter(f.matches).length;
                  const on = filter.value === value;
                  return (
                    <li key={value}>
                      <button
                        type="button"
                        className="roster-tile"
                        data-filter={value}
                        aria-pressed={on}
                        data-zero={n === 0 || undefined}
                        title={caption}
                        disabled={!known(f)}
                        onClick={() => update('filtro', on ? '' : value)}
                      >
                        <span className="roster-tile-head">
                          <Icon size={15} aria-hidden /> {title}
                        </span>
                        <strong>{known(f) ? n : '–'}</strong>
                        <small>{on ? 'Mostrando solo estos · quitar' : caption}</small>
                      </button>
                    </li>
                  );
                },
              )}
            </ul>
          }
          {toolbar}
          {unknown ? (
            unknown
          ) : none ? (
            <div className="roster-split">{none}</div>
          ) : (
            <>
              {/* With nothing filtered the count repeats «Todos los clientes (10)»: only a screen reader hears it. */}
              <p
                className={`coach-list-count${visible.length === rows.length ? ' sr-only' : ''}`}
                role="status"
              >
                {visible.length === rows.length
                  ? `${rows.length} ${who.many}`
                  : `${visible.length} de ${rows.length} ${who.many}`}
              </p>
              <div className="roster-split">
                <div className="card coach-table-wrap coach-roster-wrap">
                  <table className="coach-table coach-roster-table">
                    <caption className="sr-only">Seguimiento de {who.many}</caption>
                    <thead>
                      <tr>
                        {column('name', `${who.One}`)}
                        {showsTraining && column('week', 'Semana siguiente')}
                        {column('activity', 'Último registro')}
                        {column('weight', 'Peso · 3 sem.')}
                        {column('checkin', 'Último seguimiento')}
                        {column('priority', 'Siguiente paso')}
                      </tr>
                    </thead>
                    <tbody>
                      {/* Until the status arrives the order by priority is unknown: placeholder rows
                          instead of names that would reorder under the cursor. */}
                      {holding && (
                        <RosterSkeletonRows count={visible.length} showsTraining={showsTraining} />
                      )}
                      {!holding &&
                        visible.map((row) => (
                          <tr key={row.link.linkId} {...listRow(row)}>
                            <td>
                              <div className="coach-client-identity">
                                <ClientAvatar client={row.link.client} />
                                <Link
                                  className="coach-row-link"
                                  to={href(row.link.linkId)}
                                  title={personName(row.link.client)}
                                >
                                  {personName(row.link.client)}
                                </Link>
                                <WriteToClient client={row.link} iconOnly />
                              </div>
                            </td>
                            {showsTraining && (
                              <td>
                                <WeekStatus row={row} />
                              </td>
                            )}
                            <td>
                              <Link
                                className="roster-register"
                                to={registerHref(row.link.linkId)}
                                aria-label={`Registro de ${personName(row.link.client)}: ${activityText(row.status?.lastActivity)}`}
                              >
                                {activityText(row.status?.lastActivity)}
                              </Link>
                            </td>
                            <td>
                              <WeightChange row={row} />
                            </td>
                            <td>
                              <Checkin row={row} />
                            </td>
                            <td>
                              <NextStep row={row} href={href} />
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
                {picked && roomForPanel && (
                  <RosterInspector key={picked.link.linkId} row={picked} href={href} />
                )}
              </div>
              <ul className="card coach-cards coach-roster-cards">
                {/* The status decides the order: shown before it, the whole list was shuffled. */}
                {holding && <RosterSkeletonCards count={visible.length} />}
                {(holding ? [] : visible).map((row) => (
                  <li key={row.link.linkId}>
                    <Link className="coach-card-link" to={href(row.link.linkId)}>
                      <ClientAvatar client={row.link.client} />
                      <span className="min-w-0 flex-1 flex flex-col gap-1">
                        <strong className="coach-card-name">{personName(row.link.client)}</strong>
                        <span className="coach-muted">
                          Último registro: {activityText(row.status?.lastActivity)}
                        </span>
                        {trains(row) && row.status?.nextWeekStatus && (
                          <span className="coach-muted">
                            Semana siguiente: {weekText(row.status.nextWeekStatus).toLowerCase()}
                          </span>
                        )}
                      </span>
                      <ArrowRight size={18} aria-hidden />
                    </Link>
                    <NextStep row={row} href={href} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
      <PendingInvitations />
      <FormerClients />
    </>
  );
}

/** Rows of the roster table while it loads: the same cells, with placeholders for what they hold. */
function RosterSkeletonRows({ count, showsTraining }: { count: number; showsTraining: boolean }) {
  const cell = (width: string) => (
    <td>
      <Skeleton className={`h-4 ${width}`} />
    </td>
  );
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <tr key={i} aria-hidden="true">
          <td>
            <div className="coach-client-identity">
              <span className="coach-client-avatar animate-pulse" />
              <Skeleton className="h-4 w-28" />
            </div>
          </td>
          {showsTraining && cell('w-20')}
          {cell('w-12')}
          {cell('w-14')}
          {cell('w-24')}
          {cell('w-36')}
        </tr>
      ))}
    </>
  );
}

/** The same on a phone, where the roster is a list of cards. */
function RosterSkeletonCards({ count }: { count: number }) {
  return Array.from({ length: count }, (_, i) => (
    <li key={i} aria-hidden="true">
      <div className="coach-card-link">
        <span className="coach-client-avatar animate-pulse" />
        <span className="min-w-0 flex-1 flex flex-col gap-1">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-4 w-44" />
        </span>
      </div>
    </li>
  ));
}

/** The roster while the athletes load: tiles, controls and table in their places. */
function RosterSkeleton({ showsTraining }: { showsTraining: boolean }) {
  const labels = [
    `${who.One}`,
    ...(showsTraining ? ['Semana siguiente'] : []),
    'Último registro',
    'Peso · 3 sem.',
    'Último seguimiento',
    'Siguiente paso',
  ];
  return (
    // Not wrapped: the sheet places these blocks as direct children of the page, like the real ones.
    <>
      <p role="status" className="sr-only">
        Cargando {who.many}…
      </p>
      <ul className="roster-glance" aria-hidden="true">
        {Array.from({ length: showsTraining ? 4 : 3 }, (_, i) => (
          <li key={i}>
            <span className="roster-tile">
              <Skeleton className="h-4 w-28" />
            </span>
          </li>
        ))}
      </ul>
      <div className="coach-list-controls coach-roster-toolbar" aria-hidden="true">
        <Skeleton className="h-11 w-64" />
        <Skeleton className="h-[41px] w-80" />
        <Skeleton className="h-[41px] w-52" />
      </div>
      <div className="roster-split" aria-hidden="true">
        <div className="card coach-table-wrap coach-roster-wrap">
          <table className="coach-table coach-roster-table">
            <thead>
              <tr>
                {labels.map((label) => (
                  <th key={label} scope="col">
                    <span className="roster-sort">{label}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <RosterSkeletonRows count={13} showsTraining={showsTraining} />
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

const WIDE = '(min-width: 1500px)';
/** Whether the window has room for the panel beside the list. */
function useWide() {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia?.(WIDE);
      query?.addEventListener('change', onChange);
      return () => query?.removeEventListener('change', onChange);
    },
    () => window.matchMedia?.(WIDE).matches ?? false,
    () => false,
  );
}

/** Who the coach worked with before: folded to one line, so the roster keeps its rows. */
function FormerClients() {
  const former = useFormerClients();
  if (!former.data?.length) return null;
  const day = (iso: string | null) =>
    iso
      ? new Date(iso).toLocaleDateString('es-ES', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })
      : '—';
  return (
    <details className="coach-former">
      <summary>
        Antiguos {who.many} <span>{former.data.length}</span>
      </summary>
      <ul>
        {former.data.map((f) => (
          <li key={f.linkId}>
            <ClientAvatar client={f.client} />
            <strong>{f.client.name || f.client.email}</strong>
            <span>
              {day(f.since)} – {day(f.endedAt)}
            </span>
          </li>
        ))}
      </ul>
      <p>Ya no ves sus datos. Para volver a trabajar con alguien, envíale una invitación nueva.</p>
    </details>
  );
}

/** The one thing to do with this athlete now: what the coach owes first, then the week, then waiting. */
function NextStep({
  row,
  href,
}: {
  row: CoachRow;
  href: (linkId: string, section: string) => string;
}) {
  const showsTraining = useShowsTraining();
  const tasks = clientTasks(row);
  const task = tasks.find((t) => t.owner === 'coach');
  if (task)
    return (
      <Link className="roster-step" data-owner="coach" to={taskHref(row.link.linkId, task, href)}>
        <span className="roster-step-text">
          <span>
            {task.title}
            {task.id === 'reply' && (row.status?.pendingReplies ?? 0) > 1 && (
              <span
                className="roster-step-count"
                aria-label={`${row.status?.pendingReplies} por responder`}
              >
                {row.status?.pendingReplies}
              </span>
            )}
          </span>
          {task.id !== 'reply' && <small title={task.detail}>{task.detail}</small>}
        </span>
        <ArrowRight size={15} aria-hidden />
      </Link>
    );
  if (showsTraining && weekPending(row))
    return (
      <Link className="roster-step" data-owner="coach" to={href(row.link.linkId, 'semana')}>
        <span className="roster-step-text">
          <span>
            {row.status?.nextWeekStatus === 'CHANGED'
              ? 'Publicar cambios'
              : `${NEXT_WEEK[row.status?.nextWeekStatus ?? 'MISSING'].action} semana`}
          </span>
        </span>
        <ArrowRight size={15} aria-hidden />
      </Link>
    );
  if (tasks[0])
    return (
      <Link
        className="roster-step"
        data-owner="client"
        to={href(row.link.linkId, tasks[0].section)}
      >
        <span className="roster-step-text">
          <span>{tasks[0].title}</span>
          <small title={tasks[0].detail}>{tasks[0].detail}</small>
        </span>
        <ArrowRight size={15} aria-hidden />
      </Link>
    );
  const alert = alertSignals(row.review)[0];
  if (alert)
    return (
      <Link
        className="roster-step"
        data-owner="client"
        to={alertHref(row.link.linkId, alert, href, { status: row.status })}
      >
        <span className="roster-step-text">
          <span>{reasonStep(alert)}</span>
          <small>{reasonText(alert)}</small>
        </span>
        <ArrowRight size={15} aria-hidden />
      </Link>
    );
  return (
    <span className="roster-step" data-owner="none">
      {row.link.followup?.schedule.paused ? (
        <>
          <Clock3 size={15} aria-hidden /> En pausa
        </>
      ) : !row.status ? (
        'Seguimiento no disponible'
      ) : (
        <>
          <Check size={15} aria-hidden /> Al día
        </>
      )}
    </span>
  );
}

/** When the last seguimiento came in and whose turn it is now. */
function Checkin({ row: { status } }: { row: CoachRow }) {
  if (!status) return <span className="coach-muted">No disponible</span>;
  const late = status.signals.find((signal) => signal.reason === 'CHECKIN_MISSING')?.value;
  const [when, state] =
    status.pendingReplies > 0
      ? // «Responder seguimiento» is already the row's next step.
        [activityText(status.lastCheckin), null]
      : late
        ? // «Atrasado» already says it has not come: one line keeps the row slim.
          [late === 1 ? 'Atrasado 1 semana' : `Atrasado ${late} semanas`, null]
        : status.lastCheckin
          ? [activityText(status.lastCheckin), null]
          : ['Sin seguimientos', null];
  return (
    <span className="roster-checkin" data-due={status.pendingReplies > 0 || !!late || undefined}>
      {when}
      {state && <small>{state}</small>}
    </span>
  );
}

const weekText = (state: keyof typeof NEXT_WEEK) => NEXT_WEEK[state].label;

const signedKg = new Intl.NumberFormat('es-ES', {
  maximumFractionDigits: 1,
  signDisplay: 'exceptZero',
});

/** Kilos up or down over the last three weeks, the figure a coach reads the roster for. */
function WeightChange({ row }: { row: CoachRow }) {
  const change = row.status?.weightChange;
  if (!row.link.permissions.body || change == null) return <span className="coach-muted">—</span>;
  return (
    <span
      className="roster-weight"
      title="Media de la última semana frente a la de tres semanas antes"
    >
      {signedKg.format(change).replace('-', '−')} kg
    </span>
  );
}

function WeekStatus({ row }: { row: CoachRow }) {
  if (!trains(row)) return <span className="coach-muted">—</span>;
  if (!row.status) return <span className="coach-muted">No disponible</span>;
  const state = row.status.nextWeekStatus;
  if (!state) return <span className="coach-muted">—</span>;
  return (
    <span className="roster-week" data-state={state}>
      {state === 'SCHEDULED' ? <Check size={14} aria-hidden /> : <Clock3 size={14} aria-hidden />}
      {weekText(state)}
    </span>
  );
}
