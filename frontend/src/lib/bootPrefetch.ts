import type { QueryClient } from '@tanstack/react-query';
import { preloadRoute } from '../utils/routePreload';
import { getLocalDateString } from '../utils/dateHelper';
import { hasNutrition } from './appModules';
import { coachClientQuery, coachProfileQuery, myCoachesQuery } from './coach/api';
import { professionalSettingsQuery } from './coach/professionalSettings';
import { localIsoDate, todayPlansQuery } from './coach/today';
import { myCheckinQuery } from './coach/checkins';
import { myNutritionPlanQuery } from './coach/nutritionPlan';
import { recentWorkoutsQuery } from './workout/api';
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
    if (!window.location.search.includes('seccion='))
      void import('../components/coach/ClientWeek').catch(() => {});
    return import('../pages/CoachClientPage').catch(() => {});
  }
  // The coach's day, in the middle of the page: after the rest it would push it down.
  if (pathname === '/workout') void import('@/components/workout/TodayProgramCard').catch(() => {});
  if (pathname === '/nutrition') void import('../components/coach/PlannedDishes').catch(() => {});
  return preloadRoute(pathname);
}

/** La pantalla a la que lleva de verdad la dirección de entrada: con sesión, la portada es el Inicio. */
export const entryScreen = (pathname: string): string =>
  isPublicEntry(pathname) && !isLegalEntry(pathname) ? '/dashboard' : pathname;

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
    case '/nutrition': {
      const today = getLocalDateString();
      void queryClient.prefetchQuery(nutritionDayQuery(today));
      void queryClient.prefetchQuery(myNutritionPlanQuery(today));
      return;
    }
    case '/workout':
      void queryClient.prefetchQuery(exerciseCatalogQuery);
      void queryClient.prefetchQuery(recentWorkoutsQuery);
      void queryClient.prefetchQuery(myCoachesQuery);
      void queryClient.prefetchQuery(todayPlansQuery(localIsoDate()));
      return;
    case '/tracking':
      void queryClient.prefetchQuery(myCoachesQuery);
      for (const metric of ['weight', 'steps', 'meals'] as const)
        void queryClient.prefetchQuery(weeklyMetricQuery(metric));
      return;
    case '/tracking/peso':
      void queryClient.prefetchQuery(weeklyMetricQuery('weight'));
      return;
    case '/tracking/pasos':
      void queryClient.prefetchQuery(weeklyMetricQuery('steps'));
      return;
    default:
      return;
  }
}
