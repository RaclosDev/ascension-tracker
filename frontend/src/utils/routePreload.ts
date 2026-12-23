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

/** Entreno's other views, and the session in progress. */
export const workoutViews = {
  active: remembered(() => import('../components/workout/active-workout')),
  history: remembered(() => import('../components/workout/history')),
  templates: remembered(() => import('../components/workout/templates')),
  exercises: remembered(() => import('../components/workout/exercises-view')),
};

export const foodSearch = remembered(() => import('../components/FoodSearchModal'));

/** The pages of an athlete's file. */
export const athletePages = {
  file: remembered(() => import('../pages/CoachClientPage')),
  register: remembered(() => import('../pages/CoachClientRegisterPage')),
  workouts: remembered(() => import('../pages/CoachClientWeeklyWorkoutsPage')),
  records: remembered(() => import('../pages/CoachClientWeeklyRecordsPage')),
};

/** …and its sections. */
export const athleteSections = {
  week: remembered(() => import('../components/coach/ClientWeek')),
  programs: remembered(() => import('../components/coach/ClientPrograms')),
  training: remembered(() => import('../components/coach/ClientTraining')),
  nutrition: remembered(() => import('../components/coach/ClientNutrition')),
  powerlifting: remembered(() => import('../components/coach/ClientPowerlifting')),
  progress: remembered(() => import('../components/coach/ClientProgress')),
  metrics: remembered(() => import('../components/coach/ClientMetrics')),
  metricsChart: remembered(() => import('../components/coach/metrics/MetricsWeightChart')),
};

export const quickJump = remembered(() => import('../components/coach/QuickJump'));

/** What an athlete's name opens, from any list of them. */
export const athleteEntry = [athletePages.file, athleteSections.week, athleteSections.nutrition];

export const preloadRoute = (path: string): Promise<unknown> => {
  const loader = (screens as Record<string, Loader<unknown> | undefined>)[path];
  if (path === '/workout') return Promise.all([screens[path](), workoutHome()]).catch(() => {});
  return loader ? loader().catch(() => {}) : Promise.resolve();
};

const ROUTES_BY_ROLE = {
  athlete: ['/settings', '/utilities', '/nutrition', '/workout', '/tracking'],
  coach: ['/entrenador/atletas', '/entrenador/revisiones', '/entrenador/planificacion'],
} as const;

const PRELOAD_DELAY_MS = 2_500;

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
  // Waiting for the network counts as idle: asked for at once, they took the processor from the screen
  // being opened. Later and one by one; a tap on the menu before that still fetches its own.
  const run = async () => {
    for (const path of ROUTES_BY_ROLE[role]) {
      await new Promise<void>((next) => {
        if ('requestIdleCallback' in window) window.requestIdleCallback(() => next());
        else setTimeout(next, 200);
      });
      await preloadRoute(path);
    }
  };
  setTimeout(() => void run(), PRELOAD_DELAY_MS);
};
