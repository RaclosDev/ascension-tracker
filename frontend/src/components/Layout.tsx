import { QueryErrorNotice } from './QueryErrorNotice';
import toast from 'react-hot-toast';
import { ThemeToggle } from './ThemeToggle';
import { leaveTo } from '../hooks/use-leave-guard';
import {
  useState,
  useCallback,
  useRef,
  useEffect,
  Suspense,
  startTransition,
  CSSProperties,
} from 'react';
import { settingsQuery } from '../lib/queries';
import { DEMO, DEMO_COACH, EMBED } from '../demo/mode';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import api from '../api/client';
import BottomSheet from './BottomSheet';
import { isCoachTourFrame } from './coach/tour/frame';
import '../styles/sidebar-rail.css';
import { useWorkoutStore } from '@/lib/workout/store';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { WorkoutElapsedTimer } from './workout/WorkoutElapsedTimer';
import { lazyWithRetry } from '../utils/lazyWithRetry';
import { PageLoader } from './PageLoader';
// Only a new account sees it, once: it (and its calculators) stays out of everyone's first load.
const OnboardingScreen = lazyWithRetry(() => import('./OnboardingScreen'));
const QuickJump = lazyWithRetry(quickJump);
// Only a coach sees it, and it brings the whole review of the week with it.
const SidebarAttention = lazyWithRetry(() => import('./coach/SidebarAttention'));
const COACH_OPENS = [quickJump];
const NOTHING: typeof COACH_OPENS = [];
import { PasskeyPrompt } from './PasskeyPrompt';
import { EmailVerificationNotice } from './EmailVerificationNotice';
import { AndroidUpdatePrompt } from './android/AndroidUpdatePrompt';
import { reportAndroidAppVersion } from '../lib/android/app';
import { prefetchTabs } from '../lib/bootPrefetch';
import { preloadRoute, preloadRoutesFor, quickJump } from '../utils/routePreload';
import { useSendPendingWrites } from '../hooks/use-pending-writes';
import { useWorkoutOutbox } from '../hooks/workout/use-workout-outbox';
import ErrorBoundary from './ErrorBoundary';
import { ReauthGate } from './ReauthGate';
import { useWarmCode } from '../hooks/use-warm-code';
import { usePageScroll } from '../hooks/use-page-scroll';
import { useRefreshOnReturn } from '../hooks/use-refresh-on-return';

import { Skeleton } from './ui/skeleton';
import {
  Home,
  LineChart,
  Utensils,
  Dumbbell,
  Wrench,
  Settings,
  Ellipsis,
  LogOut,
  ChevronDown,
  GraduationCap,
  ChevronRight,
  Search,
} from 'lucide-react';
import { ActiveWorkoutBanner } from './workout/ActiveWorkoutBanner';
import { haptics } from '@/lib/haptics';
import { useAuth } from '../context/AuthContext';
import { isPathEnabled } from '../lib/appModules';
import { useCoachProfile } from '../lib/coach/api';
import { useClientTerm } from '../lib/coach/terms';
import { ProfilePhoto } from './ProfilePhoto';
import {
  coachNavItems,
  coachAccountItems,
  coachBottomPaths,
  isItemActive,
} from './coach/navigation';

// The fingerprint offer belongs on the home screens; on every page it pushed the work 60 px down.
const PASSKEY_PROMPT_PATHS = ['/dashboard'];

const navItems = [
  {
    path: '/dashboard',
    icon: <Home className="w-5 h-5" />,
    label: 'Inicio',
    shortLabel: 'Inicio',
  },
  {
    path: '/tracking',
    icon: <LineChart className="w-5 h-5" />,
    label: 'Seguimiento',
    shortLabel: 'Seguimiento',
  },
  {
    path: '/nutrition',
    icon: <Utensils className="w-5 h-5" />,
    label: 'Nutrición',
    shortLabel: 'Nutrición',
  },
  {
    path: '/workout',
    icon: <Dumbbell className="w-5 h-5" />,
    label: 'Entreno',
    shortLabel: 'Entreno',
  },
  {
    path: '/entrenador',
    icon: <GraduationCap className="w-5 h-5" />,
    label: 'Entrenador',
    shortLabel: 'Entrenador',
  },
  {
    path: '/utilities',
    icon: <Wrench className="w-5 h-5" />,
    label: 'Utilidades',
    shortLabel: 'Utilidades',
  },
  {
    path: '/settings',
    icon: <Settings className="w-5 h-5" />,
    label: 'Ajustes',
    shortLabel: 'Ajustes',
  },
];

/** One line under each entry of the "Más" sheet, so the destination reads before the tap. */
const bottomNavPaths = ['/dashboard', '/tracking', '/nutrition', '/workout'];

const personalPaths = ['/dashboard', '/tracking', '/nutrition', '/workout'];

/**
 * What shows while a page's code loads. A coach screen already wears the coach page's frame, and an
 * athlete's file an empty file frame (which folds the app's menu into icons): the page lands without the
 * menu or the margins changing under it.
 */
function PageFallback({ pathname }: { pathname: string }) {
  const blocks = (
    <div className="flex flex-col gap-4 py-4">
      <Skeleton className="h-40 w-full rounded-2xl" />
      <Skeleton className="h-60 w-full rounded-2xl" />
      <Skeleton className="h-36 w-full rounded-2xl" />
    </div>
  );
  // Empty on purpose: the file's own styles come with its code, and blocks drawn before them would move.
  if (/^\/entrenador\/atletas\/[^/]+/.test(pathname))
    return (
      <div className="coach-page coach-workspace coach-student athlete-page" aria-busy="true">
        <div className="athlete-frame" />
      </div>
    );
  if (pathname.startsWith('/entrenador'))
    return <div className="coach-page coach-workspace">{blocks}</div>;
  return blocks;
}

export default function Layout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const firstPathRef = useRef(true);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, token, logout } = useAuth();
  useWorkoutOutbox(token);
  useSendPendingWrites(token);
  const userInitial = (user?.name || user?.email || '?').trim().charAt(0).toUpperCase();
  // Google Play app: note in the account which version of the app it is used with.
  useEffect(() => {
    if (!user?.email || DEMO) return;
    reportAndroidAppVersion(user.email, (version) => api.put('/android-app/version', { version }));
  }, [user?.email]);
  const hasActiveWorkout = useWorkoutStore((s) => s.active !== null);
  const hideNav = hasActiveWorkout && location.pathname === '/workout';

  const {
    data: settings,
    isLoading: loadingConfig,
    isError: configError,
    isFetching: fetchingConfig,
    refetch: retryConfig,
  } = useQuery(settingsQuery);
  const needsOnboarding = !loadingConfig && !configError && settings === null;
  const coachProfile = useCoachProfile();
  // While the profile loads, or when it cannot, a coach screen keeps the coach's menu.
  const isCoach =
    coachProfile.data?.coach ??
    (!coachProfile.isSuccess && location.pathname.startsWith('/entrenador'));
  const clientTerm = useClientTerm(isCoach);

  useEffect(() => {
    if (isCoach && personalPaths.includes(location.pathname)) {
      navigate('/entrenador', { replace: true });
    }
  }, [isCoach, location.pathname, navigate]);

  // Once the role is known, its other screens are fetched in the background.
  const roleKnown = useCoachProfile().isSuccess;
  useEffect(() => {
    if (roleKnown) preloadRoutesFor(isCoach ? 'coach' : 'athlete');
  }, [roleKnown, isCoach]);
  const queryClient = useQueryClient();
  const modules = settings?.appModules;
  const settingsKnown = !!settings;
  useEffect(() => {
    if (!roleKnown || isCoach || !settingsKnown || DEMO) return;
    const timer = window.setTimeout(() => void prefetchTabs(queryClient, modules), 1_500);
    return () => window.clearTimeout(timer);
  }, [roleKnown, isCoach, settingsKnown, modules, queryClient]);

  usePageScroll();
  useRefreshOnReturn(!!coachProfile.data && !isCoach);
  // Cerrar el menú automáticamente al cambiar de página
  useEffect(() => {
    setSidebarOpen(false);
    setMoreMenuOpen(false);
    // Move focus to the new page so screen readers announce it; not on the first load.
    if (firstPathRef.current) {
      firstPathRef.current = false;
      return;
    }
    contentRef.current?.focus({ preventScroll: true });
  }, [location.pathname]);

  // Close more menu when clicking outside
  useEffect(() => {
    if (!moreMenuOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node | null)) {
        setMoreMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleClick);
    return () => document.removeEventListener('pointerdown', handleClick);
  }, [moreMenuOpen]);

  // The page fades in on its own (.route-fade); a whole-document View Transition used to
  // animate the fixed header and nav too, and captured the old page because the router
  // commits inside its own transition.
  const railRef = useRef<HTMLElement>(null);
  // The tab lights up with the tap, not when its screen has been drawn: on a slow phone that is a while.
  const [going, setGoing] = useState<{ from: string; to: string } | null>(null);
  // Forgotten on arrival: going back brings the same key, and with it the tab of the screen just left.
  useEffect(() => setGoing(null), [location.key]);
  const shownPath = going?.from === location.key ? going.to : location.pathname;
  const navigateTo = useCallback(
    (path: string) => {
      if (`${location.pathname}${location.search}` !== path) {
        haptics.light();
        leaveTo(path, () => {
          setGoing({ from: location.key, to: path.split(/[?#]/)[0] });
          startTransition(() => {
            navigate(path);
          });
        });
      }
    },
    [location.key, location.pathname, location.search, navigate],
  );

  // A plain <a> to one of our screens stays in the app. The router's own links have already
  // navigated by the time the click gets here, with whatever their onClick had to do.
  useEffect(() => {
    const handleGlobalClick = (e: MouseEvent) => {
      const target = e.target as Element | null;
      const anchor = target?.closest('a');
      if (!anchor) return;
      // Ctrl, Cmd, Mayús o el botón central abren el enlace en otra pestaña o ventana, como siempre.
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      const href = anchor.getAttribute('href');
      if (
        href &&
        href.startsWith('/') &&
        !href.startsWith('//') &&
        anchor.target !== '_blank' &&
        !anchor.hasAttribute('download') &&
        !anchor.hasAttribute('data-reload')
      ) {
        if (e.defaultPrevented) {
          haptics.light();
          return;
        }
        e.preventDefault();
        // El href ya lleva el prefijo del router (/demo); navigate lo vuelve a poner.
        navigateTo(DEMO ? href.replace(/^\/demo(?=\/|$)/, '') || '/' : href);
      }
    };
    document.addEventListener('click', handleGlobalClick);
    return () => document.removeEventListener('click', handleGlobalClick);
  }, [navigateTo]);

  const [jumping, setJumping] = useState(false);
  // Shown once its code is here: failing to arrive it would take the whole screen down with it.
  const jump = () =>
    quickJump().then(
      () => setJumping(true),
      () => toast.error('El buscador necesita conexión la primera vez'),
    );
  useWarmCode(isCoach ? COACH_OPENS : NOTHING);
  useEffect(() => {
    if (!isCoach) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'k' || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey)
        return;
      e.preventDefault();
      // Over another dialog it would leave what is being done there half way.
      if (
        !document.querySelector('[role*=dialog][data-state=open], [aria-modal=true], dialog[open]')
      )
        void jump();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isCoach]);

  const closeSidebar = () => setSidebarOpen(false);
  // Hide the sections of the modules the user switched off (Ajustes › Módulos).
  // «Entrenador» solo aparece a quien tiene activado el modo entrenador (y entonces es lo único).
  const visibleNav = isCoach
    ? coachNavItems.map((item) =>
        item.path === '/entrenador/atletas'
          ? { ...item, label: clientTerm.Many, shortLabel: clientTerm.Many }
          : item,
      )
    : navItems.filter((i) =>
        i.path === '/entrenador' ? false : isPathEnabled(i.path, settings?.appModules),
      );
  const bottomPaths = isCoach ? coachBottomPaths : bottomNavPaths;
  const accountItems = isCoach ? coachAccountItems : [];
  const accountActive = accountItems.some((i) => isItemActive(i.path, shownPath));
  const accountShown = accountOpen || accountActive;
  const bottomItems = visibleNav.filter((i) => bottomPaths.includes(i.path));
  const moreItems = [...visibleNav.filter((i) => !bottomPaths.includes(i.path)), ...accountItems];
  const isMoreActive = moreItems.some((i) => isItemActive(i.path, shownPath));
  // Index of the highlighted tab; the "Más" button is the last slot. -1 hides the pill.
  const activeBottomIndex = isMoreActive
    ? bottomItems.length
    : bottomItems.findIndex((i) => isItemActive(i.path, shownPath));
  if (needsOnboarding && !loadingConfig) {
    return (
      <Suspense fallback={<PageLoader />}>
        <OnboardingScreen
          onComplete={(path) => {
            // Con el token tras el #, ir a la misma dirección no recarga: y la app nueva hace falta.
            if (path && path.split('#')[0] !== window.location.pathname)
              window.location.assign(path);
            else {
              if (path) window.history.replaceState(null, '', path);
              window.location.reload();
            }
          }}
        />
      </Suspense>
    );
  }

  return (
    <div className="app-root">
      <a href="#contenido" className="skip-link">
        Saltar al contenido
      </a>
      {/* Capa de fondo oscurecida para cerrar el menú */}
      <div
        className={`mobile-overlay ${sidebarOpen ? 'active' : ''}`}
        aria-hidden="true"
        onClick={closeSidebar}
      />

      <div className="app-container has-rail">
        {/* Barra lateral / Cajón deslizable (desktop) */}
        {/* Picking a section shuts the rail at once: it reopens when the pointer comes back. */}
        <aside
          ref={railRef}
          aria-label="Menú"
          className={`sidebar ${sidebarOpen ? 'open' : ''}`}
          onMouseLeave={(event) => event.currentTarget.removeAttribute('data-shut')}
        >
          <div className="sidebar-header">
            <span className="sidebar-mono" aria-hidden="true">
              A<span className="app-wordmark-dot">.</span>
            </span>
            <div className="sidebar-brand-container">
              <span className="app-wordmark">
                Ascension<span className="app-wordmark-dot">.</span>
              </span>
              <div className="logo-subtitle">
                {isCoach ? 'Panel de entrenador' : 'Entreno · Nutrición · Peso'}
              </div>
            </div>
          </div>
          <nav className="sidebar-nav" aria-label="Navegación principal">
            {visibleNav.map((item) => {
              const isActive = isItemActive(item.path, shownPath);
              return (
                <button
                  key={item.path}
                  data-tour-nav={item.path}
                  type="button"
                  className={`nav-item ${isActive ? 'active' : ''}`}
                  title={item.label}
                  aria-current={isActive ? 'page' : undefined}
                  onMouseEnter={() => preloadRoute(item.path)}
                  onTouchStart={() => preloadRoute(item.path)}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    // The section is chosen: the rail shuts at once, under the pointer still on it.
                    railRef.current?.setAttribute('data-shut', '');
                    closeSidebar();
                    navigateTo(item.path);
                  }}
                  style={{ width: '100%', display: 'flex', alignItems: 'center' }}
                >
                  <span className="nav-icon" style={{ pointerEvents: 'none' }}>
                    {item.icon}
                  </span>
                  <span
                    className="nav-label"
                    style={{ flex: 1, textAlign: 'left', pointerEvents: 'none' }}
                  >
                    {item.label}
                  </span>
                </button>
              );
            })}
            {isCoach && (
              <button
                type="button"
                className="nav-item nav-jump"
                title="Buscar (Ctrl K)"
                aria-keyshortcuts="Control+K"
                onMouseEnter={() => void quickJump().catch(() => {})}
                onClick={(e) => {
                  e.stopPropagation();
                  railRef.current?.setAttribute('data-shut', '');
                  void jump();
                }}
              >
                <span className="nav-icon">
                  <Search className="w-5 h-5" />
                </span>
                <span className="nav-label">
                  Buscar <kbd>Ctrl K</kbd>
                </span>
              </button>
            )}
            {/* The home page already opens on these same people. */}
            {isCoach && !['/entrenador', '/entrenador/atletas'].includes(location.pathname) && (
              <Suspense fallback={null}>
                <SidebarAttention />
              </Suspense>
            )}
            <div className="sidebar-account">
              {isCoach && (
                <button
                  type="button"
                  className="nav-item sidebar-account-toggle"
                  data-tour-nav="cuenta"
                  aria-expanded={accountShown}
                  aria-controls="sidebar-account-menu"
                  title={user?.name || user?.email || undefined}
                  onClick={() => setAccountOpen(!accountShown)}
                >
                  <span className="sidebar-account-avatar" aria-hidden="true">
                    <ProfilePhoto src={user?.picture}>{userInitial}</ProfilePhoto>
                  </span>
                  <span className="sidebar-account-name">
                    <span className="sr-only">Cuenta de </span>
                    {user?.name || user?.email || 'Tu cuenta'}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 sidebar-account-chevron ${accountShown ? 'open' : ''}`}
                    aria-hidden
                  />
                </button>
              )}
              {(!isCoach || accountShown) && (
                <div id="sidebar-account-menu" className="sidebar-account-menu">
                  {accountItems.map((item) => {
                    const isActive = isItemActive(item.path, shownPath);
                    return (
                      <button
                        key={item.path}
                        data-tour-nav={item.path}
                        type="button"
                        className={`nav-item ${isActive ? 'active' : ''}`}
                        aria-current={isActive ? 'page' : undefined}
                        onMouseEnter={() => preloadRoute(item.path)}
                        onClick={() => {
                          closeSidebar();
                          navigateTo(item.path);
                        }}
                      >
                        <span className="nav-icon">{item.icon}</span>
                        <span className="nav-label" style={{ flex: 1 }}>
                          {item.label}
                        </span>
                      </button>
                    );
                  })}
                  <ThemeToggle variant="nav" />
                  <button
                    type="button"
                    className="nav-item"
                    onClick={() => {
                      closeSidebar();
                      void logout();
                    }}
                  >
                    <span className="nav-icon">
                      <LogOut className="w-5 h-5" aria-hidden />
                    </span>
                    <span className="nav-label" style={{ flex: 1 }}>
                      Cerrar sesión
                    </span>
                  </button>
                </div>
              )}
            </div>
          </nav>
        </aside>

        <main className="main-content">
          {DEMO && !EMBED && (
            <p className="demo-banner" role="note">
              <span>
                Modo demo
                <span className="demo-banner__long">
                  {DEMO_COACH
                    ? '. Datos ficticios: aquí no se guardan los cambios.'
                    : '. Datos ficticios: los cambios se pierden al recargar.'}
                </span>
              </span>{' '}
              <span>
                <a href={DEMO_COACH ? '/demo' : '/demo/entrenador'} data-reload>
                  <span className="demo-banner__long">Ver la demo de </span>
                  <span className="demo-banner__short">Demo </span>
                  {DEMO_COACH ? 'atleta' : 'entrenador'}
                </a>
                {' · '}
                <a href="/" data-reload>
                  Salir<span className="demo-banner__long"> y crear una cuenta</span>
                </a>
              </span>
            </p>
          )}
          {/* Cabecera móvil: marca a la izquierda y sesión a la derecha; se desplaza con el contenido */}
          <header className="mobile-top-bar">
            <span className="app-wordmark">
              Ascension<span className="app-wordmark-dot">.</span>
            </span>
            <div className="mobile-top-actions">
              {hideNav && <WorkoutElapsedTimer />}
              <ThemeToggle variant="icon" />
              <button
                type="button"
                className="mobile-avatar-btn"
                aria-label="Cuenta y ajustes"
                title="Cuenta y ajustes"
                onClick={() => navigateTo(isCoach ? '/entrenador/ajustes' : '/settings')}
              >
                <ProfilePhoto src={user?.picture}>
                  <span aria-hidden="true">{userInitial}</span>
                </ProfilePhoto>
              </button>
            </div>
          </header>
          <div id="contenido" ref={contentRef} tabIndex={-1} className="main-content-inner">
            {configError && !settings && (
              <QueryErrorNotice retry={retryConfig} pending={fetchingConfig} />
            )}
            <Suspense fallback={null}>
              {user?.email && !isCoachTourFrame() && <EmailVerificationNotice />}
              {!isCoachTourFrame() && <AndroidUpdatePrompt />}
            </Suspense>
            {/* A screen that fails (or is not on the device) leaves the menu usable. */}
            <ErrorBoundary resetKey={location.key}>
              <Suspense fallback={<PageFallback pathname={location.pathname} />}>
                <div key={location.pathname} className="route-fade">
                  {/* The word for the athlete is read outside React: a page drawn before it arrived starts over. */}
                  <Outlet key={clientTerm.one} />
                  {/* After the page, not before it: what the person came to do comes first. */}
                  {user?.email &&
                    !isCoachTourFrame() &&
                    PASSKEY_PROMPT_PATHS.includes(location.pathname) && (
                      <PasskeyPrompt email={user.email} />
                    )}
                </div>
              </Suspense>
            </ErrorBoundary>
          </div>
        </main>
      </div>

      <ReauthGate />

      {/* Banner flotante de entrenamiento activo en segundo plano */}
      <ActiveWorkoutBanner />

      {/* Bottom Nav */}
      <nav
        className={`mobile-bottom-nav${hideNav ? ' nav-hidden' : ''}`}
        aria-label="Navegación inferior"
        style={
          {
            '--nav-count': bottomItems.length + 1,
            '--nav-active': Math.max(activeBottomIndex, 0),
          } as CSSProperties
        }
      >
        {/* One shared highlight that slides between tabs instead of appearing on each one */}
        <span
          className={`mobile-bottom-pill${activeBottomIndex < 0 ? ' is-hidden' : ''}`}
          aria-hidden="true"
        />
        {bottomItems.map((item) => {
          const isActive = isItemActive(item.path, shownPath);
          return (
            <button
              key={item.path}
              data-tour-nav={item.path}
              type="button"
              className={`mobile-bottom-item ${isActive ? 'active' : ''}`}
              onMouseEnter={() => preloadRoute(item.path)}
              onTouchStart={() => preloadRoute(item.path)}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setMoreMenuOpen(false);
                navigateTo(item.path);
              }}
              aria-current={isActive ? 'page' : undefined}
              title={item.shortLabel}
            >
              <span className="mobile-bottom-icon" aria-hidden="true">
                {item.icon}
              </span>
              <span className="sr-only">{item.shortLabel}</span>
            </button>
          );
        })}
        {/* Botón 'Más' */}
        <button
          type="button"
          className={`mobile-bottom-item ${isMoreActive ? 'active' : ''}`}
          onMouseEnter={() => {
            preloadRoute('/utilities');
            preloadRoute('/settings');
          }}
          onTouchStart={() => {
            preloadRoute('/utilities');
            preloadRoute('/settings');
          }}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            haptics.medium();
            preloadRoute('/utilities');
            preloadRoute('/settings');
            setMoreMenuOpen(!moreMenuOpen);
          }}
          aria-label="Más opciones"
          aria-expanded={moreMenuOpen}
          aria-haspopup="dialog"
          title="Más opciones"
        >
          <span className="mobile-bottom-icon" aria-hidden="true">
            <Ellipsis className="w-5 h-5" />
          </span>
        </button>
      </nav>

      {/* Bottom Sheet Menu */}
      <BottomSheet
        isOpen={moreMenuOpen}
        onClose={() => setMoreMenuOpen(false)}
        title="Más opciones"
        variant="menu"
      >
        <nav className="more-sheet" aria-label="Más secciones">
          <ul className="more-sheet-list">
            {moreItems.map((item) => {
              const isActive = isItemActive(item.path, shownPath);
              return (
                <li key={item.path}>
                  <button
                    data-tour-nav={item.path}
                    type="button"
                    className={`more-sheet-item${isActive ? ' active' : ''}`}
                    aria-current={isActive ? 'page' : undefined}
                    onMouseEnter={() => preloadRoute(item.path)}
                    onTouchStart={() => preloadRoute(item.path)}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setMoreMenuOpen(false);
                      navigateTo(item.path);
                    }}
                  >
                    <span className="more-sheet-icon" aria-hidden="true">
                      {item.icon}
                    </span>
                    <span className="more-sheet-text">
                      <span className="more-sheet-label">{item.label}</span>
                    </span>
                    <ChevronRight className="more-sheet-chevron" size={18} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            className="more-sheet-logout"
            onClick={() => {
              setMoreMenuOpen(false);
              void logout();
            }}
          >
            <span className="more-sheet-icon" aria-hidden="true">
              <LogOut size={18} />
            </span>
            Cerrar sesión
          </button>
        </nav>
      </BottomSheet>
      {jumping && (
        <Suspense fallback={null}>
          <QuickJump
            screens={[...visibleNav, ...accountItems].map((item) => ({
              to: item.path,
              name: item.label,
              icon: item.icon,
            }))}
            onGo={navigateTo}
            onClose={() => setJumping(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
