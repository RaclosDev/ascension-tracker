import {
  queryOptions,
  type DataTag,
  type Query,
  type QueryClient,
  type QueryKey,
} from '@tanstack/react-query';
import { withDayValue } from '../utils/trackingHelpers';
import api from '../api/client';
import { getEmailStatus } from '../auth/accountAccess';
import type {
  DashboardData,
  FoodLog,
  Macros,
  Meal,
  UserSettings,
  WeekSummary,
  WeightEntry,
} from '../types/api';

/**
 * Lecturas que piden varias pantallas. Cada endpoint vive bajo una sola clave y una sola función,
 * así la caché lo comparte y el arranque puede pedirlo antes de que se monte la pantalla.
 */

/** Ajustes del usuario. El servidor contesta 204 (null) a quien aún no ha hecho la bienvenida. */
export const settingsQuery = queryOptions({
  queryKey: ['settings'] as const,
  queryFn: async ({ signal }) => {
    const res = await api.get<UserSettings | null>('/settings', { signal });
    return res.status === 204 || !res.data ? null : res.data;
  },
});

/** Resumen del peso para el Inicio, Ajustes y Utilidades. */
export const weightDashboardQuery = queryOptions({
  queryKey: ['dashboard'] as const,
  queryFn: async ({ signal }) =>
    (await api.get<DashboardData>('/weights/dashboard', { signal })).data,
});

/** Todas las pesadas. */
export const weightsQuery = queryOptions({
  queryKey: ['weights'] as const,
  queryFn: async ({ signal }) => (await api.get<WeightEntry[]>('/weights', { signal })).data,
});

const WEEKLY_ENDPOINTS = {
  weight: '/weights/weekly',
  steps: '/steps/weekly',
  meals: '/nutrition/calories/weekly',
} as const;

export type WeeklyMetric = keyof typeof WEEKLY_ENDPOINTS;

/** Semanas de peso, pasos o calorías tal cual las da el servidor. Todo `['trackingWeeks']` las refresca. */
export const weeklyMetricQuery = (metric: WeeklyMetric) =>
  queryOptions({
    queryKey: ['trackingWeeks', metric] as const,
    queryFn: async ({ signal }) =>
      (await api.get<WeekSummary[]>(WEEKLY_ENDPOINTS[metric], { signal })).data,
  });

export interface DiaryDay {
  foodLogs: FoodLog[];
  macros: Macros;
  meals: Meal[];
}

/** El diario de un día. Los ajustes no van aquí: los da `settingsQuery`. */
/** `known` are the meals another day already brought: they are the same every day. */
export const nutritionDayQuery = (date: string, known?: Meal[]) =>
  queryOptions({
    queryKey: ['nutritionData', date] as const,
    queryFn: async ({ signal }): Promise<DiaryDay> => {
      const [macros, meals, logs] = await Promise.all([
        api.get<Macros>(`/nutrition/macros?date=${date}`, { signal }),
        known ? { data: known } : api.get<Meal[]>('/nutrition/meals', { signal }),
        api.get<FoodLog[]>(`/nutrition/logs?date=${date}`, { signal }),
      ]);
      return { foodLogs: logs.data, macros: macros.data, meals: meals.data };
    },
  });

/** The latest day of the diary read so far, also on the last visit: its meals serve for one not read. */
export const latestDiaryDay = (queryClient: QueryClient) =>
  queryClient
    .getQueriesData<DiaryDay>({ queryKey: ['nutritionData'] })
    .filter(([, day]) => day)
    .sort(([a], [b]) => String(a[1]).localeCompare(String(b[1])))
    .at(-1)?.[1];

export interface TodayFood {
  eaten: number;
  target: number;
  /** Which foods are already in the sum. */
  foods?: Pick<FoodLog, 'id' | 'kcal' | 'clientKey'>[];
}

export const dayFood = (logs: FoodLog[], macros: Macros): TodayFood => ({
  eaten: Math.round(logs.reduce((sum, log) => sum + log.kcal, 0)),
  target: Math.round(macros.kcal),
  foods: logs.map(({ id, kcal, clientKey }) => ({ id, kcal, clientKey })),
});

/** Lo comido hoy frente al objetivo, para el Inicio. */
export const todayNutritionQuery = (date: string) =>
  queryOptions({
    queryKey: ['nutrition', 'today-summary', date] as const,
    queryFn: async ({ signal }): Promise<TodayFood> => {
      const [macros, logs] = await Promise.all([
        api.get<Macros>(`/nutrition/macros?date=${date}`, { signal }),
        api.get<FoodLog[]>(`/nutrition/logs?date=${date}`, { signal }),
      ]);
      return dayFood(logs.data, macros.data);
    },
    staleTime: 60 * 1000,
  });

/** Estado del correo de la cuenta (verificado o aviso de cambio de dueño). */
export const accountEmailQuery = queryOptions({
  queryKey: ['account', 'email'] as const,
  queryFn: getEmailStatus,
  retry: false,
  staleTime: 60_000,
});

/** Todo lo que enseña el peso o los pasos de un día: tras guardarlos o borrarlos. */
export function invalidateBodyViews(queryClient: QueryClient) {
  return readAgain(queryClient, [['weights'], ['dashboard'], ['trackingWeeks']]);
}

/**
 * Reads again what a change has left old. Also what was being read for the first time: invalidating does
 * not start that one over, and what left before the change would pass for fresh.
 */
export async function readAgain(queryClient: QueryClient, keys: string[][]) {
  const first = { predicate: ({ state }: Query) => state.data === undefined };
  await Promise.all(
    keys.map((queryKey) =>
      queryClient.cancelQueries({ queryKey, fetchStatus: 'fetching', ...first }),
    ),
  );
  await Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
}

/** Puts the figure the server has just confirmed in its day; null, deleted. */
export async function bodyConfirmed(
  queryClient: QueryClient,
  metric: 'weight' | 'steps',
  date: string,
  value: number | null,
) {
  // A read that left before the change would put the old figure back.
  const update = async <T>(queryKey: DataTag<QueryKey, T, Error>, change: (was: T) => T) => {
    if (queryClient.getQueryData(queryKey) === undefined) return;
    await queryClient.cancelQueries({ queryKey });
    queryClient.setQueryData<T>(queryKey, (was) => was && change(was));
  };
  await update(weeklyMetricQuery(metric).queryKey, (weeks) =>
    withDayValue(weeks, date, value, metric)!,
  );
  if (metric === 'weight')
    await update(weightsQuery.queryKey, (weights) => {
      const others = weights.filter((w) => w.date !== date);
      return value === null
        ? others
        : [...others, { date, weight: value }].sort((a, b) => a.date.localeCompare(b.date));
    });
}
