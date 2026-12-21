import { remembered, type Loader } from './lazyWithRetry';

/** Preloads lazy route chunks so navigation does not flash the Suspense fallback. */

/** El código de cada pantalla. App.tsx las monta con estos mismos cargadores: ya bajadas, salen al instante. */
export const screens = {
  '/entrenador': remembered(() => import('../pages/CoachPage')),
  '/entrenador/atletas': remembered(() => import('../pages/CoachClientsPage')),
  '/entrenador/revisiones': remembered(() => import('../pages/CoachReviewsPage')),
  '/entrenador/planificacion': remembered(() => import('../pages/CoachPlanningPage')),
  '/entrenador/ajustes': remembered(() => import('../pages/CoachSettingsPage')),
  '/settings': remembered(() => import('../pages/SettingsPage')),
  '/utilities': remembered(() => import('../pages/UtilitiesPage')),
  '/workout': remembered(() => import('../pages/WorkoutPage')),
  '/nutrition': remembered(() => import('../pages/NutritionPage')),
  '/tracking': remembered(() => import('../pages/TrackingPage')),
  '/dashboard': remembered(() => import('../pages/DashboardPage')),
};

/** Entreno es una cáscara con pestañas: su Resumen va en otro trozo. */
export const workoutHome = remembered(() => import('../components/workout/dashboard'));

export const preloadRoute = (path: string): Promise<unknown> => {
  const loader = (screens as Record<string, Loader<unknown> | undefined>)[path];
  if (path === '/workout') return Promise.all([screens[path](), workoutHome()]).catch(() => {});
  return loader ? loader().catch(() => {}) : Promise.resolve();
};

const ROUTES_BY_ROLE = {
  athlete: ['/settings', '/utilities', '/nutrition', '/workout', '/tracking'],
  coach: ['/entrenador/atletas', '/entrenador/revisiones', '/entrenador/planificacion'],
} as const;

let sessionReady = false;
const preloaded = new Set<keyof typeof ROUTES_BY_ROLE>();

/**
 * The session is ready: the screens of its role will be fetched in the background once Layout
 * knows the role (preloadRoutesFor). An athlete never downloads coach screens, nor a coach the
 * athlete's, which only compete with the screen they opened.
 */
export const preloadAllRoutes = (): void => {
  sessionReady = true;
};

export const preloadRoutesFor = (role: keyof typeof ROUTES_BY_ROLE): void => {
  if (typeof window === 'undefined' || !sessionReady || preloaded.has(role)) return;
  preloaded.add(role);
  const run = () => ROUTES_BY_ROLE[role].forEach((path) => void preloadRoute(path));
  if ('requestIdleCallback' in window) window.requestIdleCallback(run);
  else setTimeout(run, 1000);
};
