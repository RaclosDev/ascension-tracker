import { openWeekOf } from '@/lib/coach/openWeek';
import { WriteToClient } from './RosterWeek';
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { useClientTerm, useShowsTraining } from '../../lib/coach/terms';
import { useScrollEdges } from '../../hooks/use-scroll-edges';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronLeft,
  CalendarClock,
  ChevronRight,
  Dumbbell,
  MessageSquareText,
  PanelRight,
  Pause,
  Pin,
  Play,
  Settings,
  TrendingUp,
  Utensils,
  X,
  type LucideIcon,
} from 'lucide-react';
import { personName, type CoachClient } from '../../lib/coach/api';
import { useClientStatus } from '../../lib/coach/clientStatus';
import {
  nextReviewCountdown,
  nextReviewLabel,
  REVIEW_DAYS,
  useSaveSchedule,
  type ReviewSchedule,
} from '../../lib/coach/coachSchedule';
import { confirmAction } from '../../lib/confirmation';
import toast from 'react-hot-toast';
import { usePowerProfile } from '../../lib/coach/powerlifting';
import { AthleteDetails, useAthleteDetails } from './AthleteDetails';
import { ConfirmOnboarding } from './ClientSchedule';
import { AthleteNote } from './AthleteNote';
import { AthleteWarmup } from './AthleteWarmup';
import { athletePages } from '../../utils/routePreload';
import { ClientAvatar } from './ClientAvatar';
import { SectionSkeleton } from './SectionSkeleton';
import { Skeleton } from '../ui/skeleton';
import { usePageTitle } from '../../hooks/usePageTitle';
import '../../styles/coach-workspace.css';
import '../../styles/coach-student.css';
import '../../styles/coach-athlete.css';
import '../../styles/coach-primitives.css';
import { athleteParts } from '@/lib/coach/workspace';
import { who } from '@/lib/coach/who';
import { TO_HAND_IN, useWalk } from '@/lib/coach/rosterWalk';

const RECORD_ROUTES = ['registro', 'entrenos', 'comidas', 'pasos', 'peso'];
/** Pages reached from inside Progreso light up its entry. */
const PROGRESS_VIEWS = ['registro'];

/** Links between the athlete's views. Only the roster filters and the origin travel with them. */
const FILE_KEY = 'ascension_athlete_file';
/** Whether the file panel stays open beside the work, on windows with room for it. */
const PANEL_KEY = 'ascension_athlete_panel';
const ROOMY = '(min-width: 1760px)';

/** Whether the window is at least as wide as a media query asks. */
function useMedia(query: string) {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia?.(query);
      list?.addEventListener('change', onChange);
      return () => list?.removeEventListener('change', onChange);
    },
    () => window.matchMedia?.(query).matches ?? false,
    () => false,
  );
}

export function useAthleteLinks(linkId: string) {
  const [params] = useSearchParams();
  const fromReviews = params.get('origen') === 'revisiones';
  const term = useClientTerm();
  const listQuery = new URLSearchParams(params.get('lista') ?? '').toString();
  const base = `/entrenador/atletas/${encodeURIComponent(linkId)}`;
  const carried = () => {
    const next = new URLSearchParams();
    if (params.has('lista')) next.set('lista', params.get('lista') ?? '');
    if (fromReviews) next.set('origen', 'revisiones');
    return next;
  };
  const sectionHref = (section: string) => {
    const next = carried();
    next.set('seccion', section);
    return `${base}?${next}`;
  };
  const recordHref = (path: string) => {
    const next = carried();
    return `${base}/${path}${next.size ? `?${next}` : ''}`;
  };
  return {
    /** Their file, on whatever it opens on. */
    fileHref: () => `${base}?${carried()}`,
    sectionHref,
    recordHref,
    viewHref: (view: string) =>
      RECORD_ROUTES.includes(view) ? recordHref(view) : sectionHref(view),
    back: {
      to: `/entrenador/${fromReviews ? 'revisiones' : `${who.many}`}${listQuery ? `?${listQuery}` : ''}`,
      label: fromReviews ? 'Volver a seguimientos' : `Volver a ${term.many}`,
    },
  };
}

/** Whether there is something of this athlete to see there; what is not known counts as no. */
function shares(link: CoachClient, view: string) {
  const { training, nutrition, shared } = athleteParts(link);
  if (['semana', 'entrenamiento', 'entrenos'].includes(view)) return training;
  if (['nutricion', 'pauta', 'comidas'].includes(view)) return nutrition;
  if (['peso', 'pasos'].includes(view)) return link.permissions.body;
  if (['progreso', 'metricas', 'resumen', 'registro'].includes(view)) return shared;
  return view === 'revisiones' || view === 'gestion';
}

/** One athlete to the next in the list they were opened from, on the same section when they have it. */
function WalkArrows({ linkId, active }: { linkId: string; active: string }) {
  const walk = useWalk();
  const [params] = useSearchParams();
  // Preparing the same week for one athlete after another.
  const week =
    active === 'semana' && params.get('lista') === TO_HAND_IN ? params.get('semana') : null;
  const at = walk.findIndex((link) => link.linkId === linkId);
  const before = walk[at - 1];
  const after = walk[at + 1];
  const linksBefore = useAthleteLinks(before?.linkId ?? linkId);
  const linksAfter = useAthleteLinks(after?.linkId ?? linkId);
  if (at < 0 || walk.length < 2) return null;
  const arrow = (
    link: CoachClient | undefined,
    links: typeof linksAfter,
    label: string,
    Icon: LucideIcon,
  ) =>
    link ? (
      <Link
        to={
          shares(link, active)
            ? `${links.viewHref(active)}${week ? `&semana=${week}` : ''}`
            : links.fileHref()
        }
        aria-label={`${label}: ${personName(link.client)}`}
        title={personName(link.client)}
      >
        <Icon size={16} aria-hidden />
      </Link>
    ) : (
      <span aria-hidden="true">
        <Icon size={16} />
      </span>
    );
  return (
    <nav className="athlete-walk" aria-label="Lista">
      {arrow(before, linksBefore, 'Anterior', ChevronLeft)}
      <small>
        {at + 1} de {walk.length}
      </small>
      {arrow(after, linksAfter, 'Siguiente', ChevronRight)}
    </nav>
  );
}

/**
 * Pausing follow-ups was five clicks deep in the athlete's settings: here it is one, beside the date,
 * with what it does said in the confirmation.
 */
function PauseToggle({
  linkId,
  schedule,
  short,
}: {
  linkId: string;
  schedule: ReviewSchedule;
  /** Where the heading above already says it is the follow-up. */
  short?: boolean;
}) {
  const save = useSaveSchedule(linkId);
  const paused = schedule.paused;
  return (
    <button
      type="button"
      className="athlete-review-toggle"
      disabled={save.isPending}
      onClick={async () => {
        if (
          !paused &&
          !(await confirmAction({
            title: 'Pausar el seguimiento',
            description:
              'Se paran los recordatorios y avisos de seguimiento. Conservas su historial y sus permisos, y sigue ocupando una plaza. Puedes reanudarlo cuando quieras.',
            confirmLabel: 'Pausar',
          }))
        )
          return;
        save.mutate(
          { ...schedule, paused: !paused },
          {
            onSuccess: () =>
              toast.success(paused ? 'Seguimiento reanudado' : 'Seguimiento en pausa'),
            onError: () => toast.error('No se pudo cambiar el seguimiento'),
          },
        );
      }}
    >
      {paused ? <Play size={12} aria-hidden /> : <Pause size={12} aria-hidden />}
      {paused ? 'Reanudar' : short ? 'Pausar' : 'Pausar seguimiento'}
    </button>
  );
}

/** Which views the coach can open with the athlete's current permissions and agreed services. */
export function useAthleteViews(link: CoachClient) {
  const power = usePowerProfile(link.linkId, link.permissions.training);
  const { training, nutritionService, nutrition, shared } = athleteParts(link);
  const every = [
    {
      id: 'entrenamiento',
      label: 'Entrenamiento',
      icon: Dumbbell,
      views: [
        { id: 'semana', label: 'Planificación', visible: training },
        { id: 'entrenamiento', label: 'Plantillas de entreno', visible: training },
        {
          id: 'powerlifting',
          label: 'Powerlifting',
          visible: training && !!power.data?.profile.enabled,
        },
        { id: 'entrenos', label: 'Entrenos hechos', visible: training },
      ],
    },
    {
      id: 'nutricion',
      label: 'Nutrición',
      icon: Utensils,
      // Contracted but not shared yet: the tab stays and explains how the athlete grants it.
      views: [
        { id: 'nutricion', label: 'Diario de comidas', visible: nutritionService },
        { id: 'pauta', label: 'Pauta de nutrición', visible: nutritionService },
      ],
    },
    {
      id: 'progreso',
      label: 'Progreso',
      icon: TrendingUp,
      // The weekly tracking as the athlete sees it, and the numbers drawn from it.
      views: [
        { id: 'progreso', label: 'Tracking semanal', visible: shared },
        { id: 'metricas', label: 'Métricas', visible: shared },
      ],
    },
    {
      id: 'revisiones',
      label: 'Seguimientos',
      icon: MessageSquareText,
      views: [{ id: 'revisiones', label: 'Seguimientos', visible: true }],
    },
    {
      id: 'gestion',
      label: `Ajustes del ${who.one}`,
      icon: Settings,
      views: [{ id: 'gestion', label: `Ajustes del ${who.one}`, visible: true }],
    },
  ];
  const groups = every
    .map((group) => ({ ...group, views: group.views.filter((view) => view.visible) }))
    .filter((group) => group.views.length > 0);
  return {
    groups,
    /** A section of the file, shown or not: tells a hidden one from an address that never existed. */
    known: (view: string) => every.some((g) => g.views.some((v) => v.id === view)),
    has: (view: string) => groups.some((g) => g.views.some((v) => v.id === view)),
    /** Views the coach can see in the menu but the athlete has not shared yet. */
    locked: (view: string) =>
      (view === 'nutricion' || view === 'pauta') && nutritionService && !nutrition,
  };
}

/**
 * The athlete's file while the athlete loads: the same frame, rail and menu rows as {@link AthleteShell},
 * with placeholders where the name and the sections go, so nothing moves when they arrive.
 */
export function AthleteShellSkeleton({
  linkId,
  children,
}: {
  linkId: string;
  children?: ReactNode;
}) {
  const links = useAthleteLinks(linkId);
  const panelLook = useMedia('(min-width: 1024px)');
  return (
    <div className="athlete-frame" role="status" aria-label={`Cargando ficha del ${who.one}…`}>
      <aside className="athlete-rail" aria-hidden="true">
        <span className="athlete-back">
          {panelLook ? <ChevronLeft size={16} aria-hidden /> : <ArrowLeft size={16} aria-hidden />}
          {panelLook
            ? links.back.label.replace(/^Volver a (.)/, (_, first: string) => first.toUpperCase())
            : links.back.label}
        </span>
        <div className={`athlete-header${panelLook ? ' athlete-header-slim' : ''}`}>
          <div className="athlete-identity">
            <span className="coach-client-avatar animate-pulse" />
            <div className="min-w-0 flex flex-col gap-1">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-3.5 w-24" />
            </div>
          </div>
          {panelLook && (
            <div className="athlete-actions">
              <Skeleton className="h-9 w-full" />
            </div>
          )}
        </div>
        <div className="coach-client-nav athlete-nav">
          <div className="athlete-tabs">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="athlete-group">
                <span className="athlete-group-link">
                  <Skeleton className="h-4 w-4" />
                  <Skeleton className="h-4 w-24" />
                </span>
              </div>
            ))}
          </div>
        </div>
      </aside>
      {panelLook && (
        <span className="athlete-file-toggle athlete-file-button" aria-hidden="true">
          <PanelRight size={16} aria-hidden />
          <span>Ficha</span>
        </span>
      )}
      <div className="athlete-main">{children ?? <SectionSkeleton />}</div>
    </div>
  );
}

export function AthleteShell({
  link,
  active,
  back,
  children,
}: {
  link: CoachClient;
  active: string;
  /** Overrides the link back to the roster, e.g. to return from a day to its week. */
  back?: { to: string; label: string };
  children: ReactNode;
}) {
  const links = useAthleteLinks(link.linkId);
  const { groups } = useAthleteViews(link);
  const status = useClientStatus(true, link.linkId);
  const pending = status.data?.find((s) => s.linkId === link.linkId)?.pendingReplies ?? 0;
  const current = ['resumen', 'peso', 'pasos'].includes(active)
    ? 'metricas'
    : PROGRESS_VIEWS.includes(active)
      ? 'progreso'
      : active;
  const activeGroup = groups.find((group) => group.views.some((view) => view.id === current));
  const setup = link.setup;
  const followup = link.followup;
  // Training facts only where training is part of the job: a dietitian's client has no «material».
  const showsTraining = useShowsTraining();
  const trains = showsTraining && setup?.services.training !== false;
  const days = !trains
    ? null
    : setup?.trainingDays
      ? `${setup.trainingDays} ${setup.trainingDays === 1 ? 'día' : 'días'} por semana`
      : null;
  // Short form: the weekday it repeats on and how long until the next one; the full date is in the tooltip.
  const review = followup && {
    text: followup.schedule.paused
      ? 'Seguimiento en pausa'
      : // The weekday it repeats on and how soon, on one line; the icon says it is the follow-up.
        [
          REVIEW_DAYS[followup.schedule.day - 1].replace(/o$/, 'os'),
          followup.nextDueAt && nextReviewCountdown(followup),
        ]
          .filter(Boolean)
          .join(' · '),
    title:
      followup.schedule.paused || !followup.nextDueAt
        ? undefined
        : `Próximo seguimiento: ${nextReviewLabel(followup)}`,
    day: REVIEW_DAYS[followup.schedule.day - 1].replace(/o$/, 'os'),
    next: followup.schedule.paused
      ? 'En pausa'
      : followup.nextDueAt
        ? `El próximo, ${nextReviewCountdown(followup)}`
        : '',
  };
  const goBack = back ?? links.back;
  const details = useAthleteDetails();
  const hasContext = !!(setup?.goal || (trains && setup?.equipment));
  // Desktop rail: goal, equipment and note fold away so the menu sits right under the name.
  const [fileOpen, setFileOpen] = useState(() => localStorage.getItem(FILE_KEY) === '1');
  // The look with a file panel: docked and remembered where there is room, floating and closed elsewhere.
  const panelLook = useMedia('(min-width: 1024px)');
  const roomy = useMedia(ROOMY);
  // Beside the work wherever it fits; the week needs its whole width on a laptop.
  const medium = useMedia('(min-width: 1360px)');
  const beside = roomy || (medium && active !== 'semana');
  const [docked, setDocked] = useState(() => localStorage.getItem(PANEL_KEY) !== '0');
  const [floating, setFloating] = useState(false);
  const panelOpen = roomy ? docked : floating;
  const panelToggle = useRef<HTMLButtonElement>(null);
  const setPanel = (open: boolean) => {
    if (roomy) {
      localStorage.setItem(PANEL_KEY, open ? '1' : '0');
      setDocked(open);
    } else setFloating(open);
    if (!open) panelToggle.current?.focus();
  };
  const panelClose = useRef<HTMLButtonElement>(null);
  // A floating panel covers the work, so the keyboard moves into it and Escape closes it.
  useEffect(() => {
    if (floating && !beside) panelClose.current?.focus();
  }, [floating, beside]);
  // Working outside of it puts it away: what it covers could not be reached.
  useEffect(() => {
    if (!floating || beside) return;
    const away = (event: PointerEvent) => {
      const at = event.target as Element | null;
      if (
        at?.closest('.athlete-main') &&
        !at.closest('#athlete-file, [aria-controls="athlete-file"]')
      )
        setFloating(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [floating, beside]);
  const pinnedNote = link.notes?.pinnedNote ?? '';

  // Fetch the other athlete pages ahead of time so switching tabs never blanks the header.
  useEffect(() => {
    if (import.meta.env.MODE === 'test') return;
    for (const load of Object.values(athletePages)) void load().catch(() => {});
  }, []);

  // On a phone the menu scrolls sideways: keep the entry you are on in sight.
  const tabs = useRef<HTMLDivElement>(null);
  const activeId = activeGroup?.id;
  const viewLabel =
    { peso: 'Peso', pasos: 'Pasos', registro: 'Día a día' }[active] ??
    activeGroup?.views.find((view) => view.id === current)?.label;
  usePageTitle([viewLabel, personName(link.client)].filter(Boolean).join(' · '));
  useScrollEdges(tabs);
  useEffect(() => {
    // Centred, so the tabs on both sides of it show there is more to slide to.
    const on = tabs.current?.querySelector<HTMLElement>('[aria-current="page"]');
    const row = tabs.current;
    if (on && row && row.scrollWidth > row.clientWidth)
      row.scrollTo?.({ left: on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2 });
  }, [activeId]);

  // The athlete's file: a rail with who they are and every area, and the work beside it.
  /** The planning opens on the week it was left on. */
  const menuHref = (view: string) => {
    const week = view === 'semana' ? openWeekOf(link.linkId) : undefined;
    return week ? `${links.viewHref(view)}&semana=${week}` : links.viewHref(view);
  };
  return (
    <div className="athlete-frame">
      <aside className="athlete-rail" aria-label={`Ficha del ${who.one}`}>
        <div className="athlete-top">
          {panelLook ? (
            <Link to={goBack.to} className="athlete-back" aria-label={goBack.label}>
              <ChevronLeft size={16} aria-hidden />
              {goBack.label.replace(/^Volver a (.)/, (_, first: string) => first.toUpperCase())}
            </Link>
          ) : (
            <Link to={goBack.to} className="athlete-back">
              <ArrowLeft size={16} aria-hidden />
              {goBack.label}
            </Link>
          )}
          <WalkArrows linkId={link.linkId} active={active} />
        </div>
        {panelLook ? (
          <header className="athlete-header athlete-header-slim">
            <div className="athlete-identity">
              <ClientAvatar client={link.client} />
              <div className="min-w-0">
                <h1 className="athlete-name" title={personName(link.client)}>
                  {personName(link.client)}
                </h1>
                {days && <p className="athlete-meta">{days}</p>}
              </div>
            </div>
            <div className="athlete-actions">
              <WriteToClient client={link} />
            </div>
            {pending > 0 && (
              <Link
                to={links.sectionHref('revisiones')}
                style={active === 'revisiones' ? { visibility: 'hidden' } : undefined}
                className="btn btn-primary athlete-followup"
              >
                Responder {pending}
                <span>{pending === 1 ? 'seguimiento' : 'seguimientos'}</span>
              </Link>
            )}
          </header>
        ) : (
          <header className="athlete-header" data-folded={fileOpen ? undefined : ''}>
            <div className="athlete-identity">
              <ClientAvatar client={link.client} />
              <div className="min-w-0">
                <h1 className="athlete-name">{personName(link.client)}</h1>
                <p className="athlete-meta">
                  {days} <WriteToClient client={link} />
                </p>
                {review && followup && (
                  <p className="athlete-meta athlete-review" title={review.title}>
                    <CalendarClock size={13} aria-label="Seguimiento" />
                    <span className="athlete-review-text">{review.text}</span>
                    <PauseToggle linkId={link.linkId} schedule={followup.schedule} />
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              className="athlete-file-toggle"
              aria-expanded={fileOpen}
              onClick={() => {
                localStorage.setItem(FILE_KEY, fileOpen ? '0' : '1');
                setFileOpen(!fileOpen);
              }}
            >
              <ChevronRight size={14} aria-hidden />
              Ficha
              <small>{trains ? 'objetivo, material y nota' : 'objetivo y nota'}</small>
            </button>
            <div className="athlete-context-wrap">
              <dl className="athlete-context">
                <div>
                  <dt>Objetivo</dt>
                  <dd title={setup?.goal || undefined}>
                    {setup?.goal || <Link to={links.sectionHref('gestion')}>Añadir objetivo</Link>}
                  </dd>
                </div>
                {trains && (
                  <div>
                    <dt>Material</dt>
                    <dd title={setup?.equipment || undefined}>
                      {setup?.equipment || (
                        <Link to={links.sectionHref('gestion')}>Añadir material</Link>
                      )}
                    </dd>
                  </div>
                )}
              </dl>
              {hasContext && (
                <button
                  type="button"
                  className="athlete-context-toggle"
                  aria-haspopup="dialog"
                  aria-expanded={details.open}
                  aria-controls={details.open ? 'athlete-details' : undefined}
                  aria-label="Ver objetivo, material y nota completos"
                  title="Ver todo"
                  onClick={(e) => details.toggle(e.currentTarget)}
                >
                  <ChevronRight size={14} aria-hidden />
                </button>
              )}
            </div>
            {pending > 0 && (
              <Link
                to={links.sectionHref('revisiones')}
                style={active === 'revisiones' ? { visibility: 'hidden' } : undefined}
                className="btn btn-primary athlete-followup"
              >
                Responder {pending}
                <span>{pending === 1 ? 'seguimiento' : 'seguimientos'}</span>
              </Link>
            )}
            <AthleteNote key={link.linkId} link={link} onShow={details.toggle} />
            {details.anchor && (
              <AthleteDetails link={link} anchor={details.anchor} onClose={details.close} />
            )}
          </header>
        )}
        <nav className="coach-client-nav athlete-nav" aria-label={`Secciones del ${who.one}`}>
          <div className="athlete-tabs" ref={tabs}>
            {groups.map((group) => {
              const isCurrent = group === activeGroup;
              const single = group.views.length === 1;
              return (
                <div key={group.id} className="athlete-group" data-current={isCurrent || undefined}>
                  <Link
                    to={menuHref(group.views[0].id)}
                    className="athlete-group-link"
                    aria-current={isCurrent ? (single ? 'page' : 'true') : undefined}
                    data-athlete-nav={
                      isCurrent && !single
                        ? undefined
                        : group.views.map((view) => view.id).join(' ')
                    }
                  >
                    <group.icon size={16} aria-hidden />
                    {group.label}
                    {group.id === 'revisiones' && pending > 0 && (
                      <span className="athlete-badge" aria-label={`${pending} por responder`}>
                        {pending}
                      </span>
                    )}
                  </Link>
                  {!single && (
                    <div className="athlete-subtabs" role="group" aria-label={group.label}>
                      {group.views.map((view) => (
                        <Link
                          key={view.id}
                          to={menuHref(view.id)}
                          aria-current={view.id === current ? 'page' : undefined}
                          data-athlete-nav={view.id}
                        >
                          {view.label}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </nav>
        {panelLook && !panelOpen && pinnedNote && (
          <button type="button" className="athlete-pinned" onClick={() => setPanel(true)}>
            <span>
              <Pin size={14} aria-hidden />
              Nota fijada
              <em>Ficha</em>
            </span>
            <p>{pinnedNote}</p>
          </button>
        )}
      </aside>
      {panelLook && (
        <button
          type="button"
          ref={panelToggle}
          className="athlete-file-toggle athlete-file-button"
          aria-expanded={panelOpen}
          aria-controls="athlete-file"
          onClick={() => setPanel(!panelOpen)}
        >
          <PanelRight size={16} aria-hidden />
          <span>Ficha</span>
        </button>
      )}
      {/* The name of the view, for the look that puts it on the window's bar. */}
      <div
        className="athlete-main"
        style={{ '--view-title': JSON.stringify(viewLabel ?? '') } as CSSProperties}
      >
        {viewLabel && <h2 className="athlete-titlebar">{viewLabel}</h2>}
        {children}
      </div>
      {panelLook && panelOpen && (
        <aside
          id="athlete-file"
          className="athlete-file"
          aria-label={`Ficha de ${personName(link.client)}`}
          data-docked={beside || undefined}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && !beside) setPanel(false);
          }}
        >
          <header>
            <h2>Ficha</h2>
            <button
              type="button"
              ref={panelClose}
              className="athlete-file-close"
              aria-label="Cerrar la ficha"
              title="Cerrar"
              onClick={() => setPanel(false)}
            >
              <X size={16} aria-hidden />
            </button>
          </header>
          <div className="athlete-file-body">
            <section className="athlete-file-note">
              <h3>
                <Pin size={14} aria-hidden />
                Nota fijada
              </h3>
              <AthleteNote key={link.linkId} link={link} />
            </section>
            <div className="athlete-context-wrap">
              <div className="athlete-context">
                <section>
                  <h3>Objetivo</h3>
                  <p>
                    {setup?.goal || <Link to={links.sectionHref('gestion')}>Añadir objetivo</Link>}
                  </p>
                </section>
                {trains && (
                  <section>
                    <h3>Material</h3>
                    <p>
                      {setup?.equipment || (
                        <Link to={links.sectionHref('gestion')}>Añadir material</Link>
                      )}
                    </p>
                  </section>
                )}
              </div>
            </div>
            {review && followup && (
              <section>
                <h3>Seguimiento semanal</h3>
                <div className="athlete-file-review" title={review.title}>
                  <p>
                    {review.day}
                    {review.next && <small>{review.next}</small>}
                  </p>
                  {setup && !setup.reviewed ? (
                    <ConfirmOnboarding link={link} />
                  ) : (
                    <PauseToggle linkId={link.linkId} schedule={followup.schedule} short />
                  )}
                </div>
              </section>
            )}
          </div>
        </aside>
      )}
      <AthleteWarmup link={link} />
    </div>
  );
}
