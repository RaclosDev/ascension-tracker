import {
  hashKey,
  type FetchQueryOptions,
  type QueryClient,
  type QueryKey,
} from '@tanstack/react-query';
import { athletePages, athleteSections, preloadRoute } from '../utils/routePreload';
import { getLocalDateString } from '../utils/dateHelper';
import { hasNutrition, isPathEnabled } from './appModules';
import { coachClientQuery, coachProfileQuery, myCoachesQuery } from './coach/api';
import { professionalSettingsQuery } from './coach/professionalSettings';
import { localIsoDate, todayPlansQuery } from './coach/today';
import { myCheckinQuery } from './coach/checkins';
import { myNutritionPlanQuery } from './coach/nutritionPlan';
import { getWorkoutAccountRevision } from './workout/accountIdentity';
import { recentWorkoutsQuery, workoutHistoryQuery } from './workout/api';
import { exerciseCatalogQuery } from './workout/catalog-query';
import { isLegalEntry, isPublicEntry } from '../auth/sessionSignal';
import {
  accountEmailQuery,
  nutritionDayQuery,
  settingsQuery,
  todayNutritionQuery,
  weeklyMetricQuery,
  weightDashboardQuery,
  weightsQuery,
} from './queries';

/**
 * El arranque con sesión iba en cascada: refresh → consentimientos → ajustes y perfil → página →
 * datos de la página. Aquí, en cuanto hay token, se piden a la vez los consentimientos (los pide
 * ConsentGate), lo del menú y los datos de la pantalla a la que se entra; el trozo de JS de la
 * pantalla se baja mientras tanto, sin esperar al token.
 *
 * Solo son lecturas: el servidor las permite sin consentimiento (ConsentInterceptor solo frena
 * escrituras) y nada se enseña hasta que ConsentGate deja pasar. Todo va a la caché de esta cuenta,
 * que se vacía al cambiar de cuenta (AuthContext).
 */

const COACH_CLIENT = /^\/entrenador\/atletas\/([^/]+)\/?$/;

/** El JS de la pantalla de entrada. No necesita sesión, así que sale mientras se recupera. */
export function preloadEntryChunk(pathname: string): Promise<unknown> {
  if (COACH_CLIENT.test(pathname)) {
    // The week is what the file opens on, unless the address asks for another section.
    if (!window.location.search.includes('seccion=')) void athleteSections.week().catch(() => {});
    return athletePages.file().catch(() => {});
  }
  if (pathname === '/nutrition') void import('../components/coach/PlannedDishes').catch(() => {});
  return preloadRoute(pathname);
}

/** La pantalla a la que lleva de verdad la dirección de entrada: con sesión, la portada es el Inicio. */
export const entryScreen = (pathname: string): string =>
  isPublicEntry(pathname) && !isLegalEntry(pathname) ? '/dashboard' : pathname;

/** Of any shape: they are only asked for, nobody here reads them. */
type EntryQuery = FetchQueryOptions<unknown, Error, unknown, QueryKey>;

/** What each of the athlete's tabs reads first. Home, which decides as it goes, is below. */
function screenQueries(pathname: string): EntryQuery[] {
  const of = (...queries: unknown[]) => queries as EntryQuery[];
  switch (pathname) {
    case '/nutrition': {
      const today = getLocalDateString();
      return of(nutritionDayQuery(today), myNutritionPlanQuery(today));
    }
    case '/workout':
      return of(
        exerciseCatalogQuery,
        recentWorkoutsQuery,
        myCoachesQuery,
        todayPlansQuery(localIsoDate()),
      );
    case '/tracking':
      return of(
        myCoachesQuery,
        ...(['weight', 'steps', 'meals'] as const).map((metric) => weeklyMetricQuery(metric)),
      );
    case '/tracking/peso':
      return of(weeklyMetricQuery('weight'));
    case '/tracking/pasos':
      return of(weeklyMetricQuery('steps'));
    default:
      return [];
  }
}

const whenIdle = () =>
  new Promise<void>((next) => {
    if ('requestIdleCallback' in window) window.requestIdleCallback(() => next());
    else setTimeout(next, 200);
  });

/** The account whose tabs are ready. */
let tabsReady: number | undefined;
/**
 * The athlete's other tabs, read once the one they opened is done, so the first tap on each finds it
 * full. Their own data only, a query at a time, and never on a slow or metered connection.
 */
export async function prefetchTabs(
  queryClient: QueryClient,
  modules: string | null | undefined,
): Promise<void> {
  const net = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } })
    .connection;
  const account = getWorkoutAccountRevision();
  if (tabsReady === account || net?.saveData || /2g|3g/.test(net?.effectiveType ?? '')) return;
  tabsReady = account;
  const paths = ['/tracking', '/nutrition', '/workout'].filter((p) => isPathEnabled(p, modules));
  for (const query of paths.flatMap(screenQueries)) {
    await whenIdle();
    // What the athlete is waiting for goes first.
    for (let wait = 0; queryClient.isFetching() && wait < 40; wait++)
      await new Promise((next) => setTimeout(next, 250));
    if (account !== getWorkoutAccountRevision()) {
      if (tabsReady === account) tabsReady = undefined;
      return;
    }
    // Something saved meanwhile leaves this answer old, and its arrival would hide that it is.
    let outdated = false;
    const hash = hashKey(query.queryKey);
    const stop = queryClient.getQueryCache().subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'invalidate')
        outdated ||= event.query.queryHash === hash;
    });
    await queryClient.prefetchQuery(query);
    stop();
    if (outdated) void queryClient.invalidateQueries({ queryKey: query.queryKey, exact: true });
  }
}

export function prefetchEntryData(queryClient: QueryClient, pathname: string): void {
  // Lo que pide el menú (Layout) en todas las pantallas con sesión.
  void queryClient.prefetchQuery(settingsQuery);
  void queryClient.prefetchQuery(coachProfileQuery);
  void queryClient.prefetchQuery(accountEmailQuery);

  const coachClient = COACH_CLIENT.exec(pathname);
  if (coachClient) {
    const linkId = decodeURIComponent(coachClient[1]);
    void queryClient.prefetchQuery(coachClientQuery(linkId));
    void queryClient.prefetchQuery(professionalSettingsQuery);
    return;
  }

  switch (pathname) {
    case '/dashboard': {
      // La tarjeta «Hoy» enseña el seguimiento de cada entrenador: se pide en cuanto se sabe cuáles son.
      void queryClient
        .fetchQuery(myCoachesQuery)
        .then((coaches) => {
          coaches.forEach((coach) => {
            void queryClient.prefetchQuery(myCheckinQuery(coach.linkId));
          });
          if (coaches.some((coach) => coach.powerliftingEnabled && coach.permissions.training))
            void queryClient.prefetchQuery(recentWorkoutsQuery);
        })
        .catch(() => {});
      void queryClient.prefetchQuery(weightDashboardQuery);
      void queryClient.prefetchQuery(weightsQuery);
      void queryClient.prefetchQuery(weeklyMetricQuery('weight'));
      const today = localIsoDate();
      void queryClient.prefetchQuery(todayPlansQuery(today));
      // Whether today's session is already done decides what the card of the day says.
      void queryClient.prefetchInfiniteQuery(workoutHistoryQuery);
      // Lo comido hoy solo sale si el módulo de nutrición está activo: se decide con los ajustes.
      void queryClient
        .fetchQuery(settingsQuery)
        .then((settings) => {
          if (hasNutrition(settings?.appModules))
            void queryClient.prefetchQuery(todayNutritionQuery(today));
        })
        .catch(() => {});
      return;
    }
    default:
      for (const query of screenQueries(pathname)) void queryClient.prefetchQuery(query);
  }
}
