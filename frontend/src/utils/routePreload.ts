/** Preloads lazy route chunks so navigation does not flash the Suspense fallback. */

export const preloadRoute = (path: string): Promise<unknown> => {
  const loader = (() => {
    switch (path) {
      case '/entrenador':
        return import('../pages/CoachPage');
      case '/entrenador/atletas':
        return import('../pages/CoachClientsPage');
      case '/entrenador/revisiones':
        return import('../pages/CoachReviewsPage');
      case '/entrenador/planificacion':
        return import('../pages/CoachPlanningPage');
      case '/entrenador/ajustes':
        return import('../pages/CoachSettingsPage');
      case '/settings':
        return import('../pages/SettingsPage');
      case '/utilities':
        return import('../pages/UtilitiesPage');
      case '/workout':
        return import('../pages/WorkoutPage');
      case '/nutrition':
        return import('../pages/NutritionPage');
      case '/tracking':
        return import('../pages/TrackingPage');
      case '/dashboard':
        return import('../pages/DashboardPage');
      default:
        return Promise.resolve();
    }
  })();

  return loader.catch(() => {});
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
