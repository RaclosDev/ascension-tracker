import { useBodyWrites } from '../lib/bodyWrites';
import { formatNumber } from '../utils/formatNumber';
import { QueryErrorNotice } from '../components/QueryErrorNotice';
import { useEffect, useMemo, useRef, useState, Suspense, type ComponentProps } from 'react';
import type * as Charts from '../components/dashboard/WeightCharts';
import { lazyWithRetry } from '../utils/lazyWithRetry';
import { toWeeklyDeltaData, toWeightChartData } from '../lib/weightCharts';
import type { WeightEntry } from '../types/api';
import { useQueries, useQuery } from '@tanstack/react-query';
import { settingsQuery, weightsQuery } from '../lib/queries';
import { mondayOf, weeklyPace, weighInStreak, weightWeeks } from '../lib/weightFacts';
import { Skeleton } from '../components/ui/skeleton';
import { DashboardChartsSkeleton } from '../components/workout/skeletons/DashboardChartsSkeleton';
import { QuickWeightCard } from '../components/dashboard/QuickWeightCard';
import { RatePicker } from '../components/dashboard/RatePicker';
import { useRatePreference, calcEstimatedDate, formatEstimate } from '../hooks/useRatePreference';
import { hasBodyTracking, hasNutrition } from '../lib/appModules';
import { TodayCard } from '../components/dashboard/TodayCard';
import { useWorkoutTodayPending } from '../components/dashboard/coachToday';
import { useMyCoaches } from '../lib/coach/api';
import { useConsents } from '../lib/consents';
import { homeCheckinQuery } from '../lib/coach/checkins';
import '../styles/athlete-home.css';
import { useLocalToday } from '../hooks/use-local-today';
import { HomeOverview, type HomeOverviewProps } from '../components/dashboard/HomeOverview';
import {
  FocusWeightWait,
  HomeFocusSkeleton,
  HomeOverviewSkeleton,
} from '../components/dashboard/HomeOverviewSkeleton';
import {
  rememberFocusHeights,
  rememberHomeShape,
  lastHomeShape,
} from '../components/dashboard/homeShape';
import { Target } from 'lucide-react';
import { Reveal } from '../components/ui/Reveal';

const WeightTrendChart = lazyWithRetry<ComponentProps<typeof Charts.WeightTrendChart>>(() =>
  import('../components/dashboard/WeightCharts').then((m) => ({ default: m.WeightTrendChart })),
);
const WeightEvolution = lazyWithRetry<ComponentProps<typeof Charts.WeightEvolution>>(() =>
  import('../components/dashboard/WeightCharts').then((m) => ({ default: m.WeightEvolution })),
);
const WeeklyChangeChart = lazyWithRetry<ComponentProps<typeof Charts.WeeklyChangeChart>>(() =>
  import('../components/dashboard/WeightCharts').then((m) => ({ default: m.WeeklyChangeChart })),
);

export default function DashboardPage() {
  const { pref, update: updateRatePref } = useRatePreference();
  const coaches = useMyCoaches();
  const performance =
    coaches.data?.some(
      (coach) =>
        ['PERFORMANCE', 'GENERAL'].includes(coach.setup?.goalFocus ?? '') ||
        (coach.powerliftingEnabled && coach.setup?.services.nutrition === false),
    ) ?? false;
  const maintenance = coaches.data?.some((coach) => coach.setup?.goalFocus === 'MAINTAIN') ?? false;

  const {
    data: savedWeights,
    isLoading: loadingWeights,
    isError: errorWeights,
    isFetching: fetchingWeights,
    refetch: refetchWeights,
  } = useQuery(weightsQuery);

  const waiting = useBodyWrites();
  // A weight the server has not confirmed yet is a weight all the same.
  const weights = useMemo(() => {
    const kept = waiting.filter((item) => item.metric === 'weight');
    const saved = savedWeights ?? [];
    if (!kept.length) return saved;
    return [
      ...saved.filter((w) => !kept.some((k) => k.date === w.date)),
      ...kept.flatMap(({ date, value }) => (value === null ? [] : [{ date, weight: value }])),
    ].sort((a, b) => a.date.localeCompare(b.date));
  }, [savedWeights, waiting]);

  const {
    data: ownSettings,
    isLoading: loadingSettings,
    isError: errorSettings,
    isFetching: fetchingSettings,
    fetchStatus,
    refetch: refetchSettings,
  } = useQuery(settingsQuery);
  // The goal weight a coach set wins over the one the user typed at sign-up: it is the one they work to.
  const coachSetup = coaches.data?.find((coach) => coach.setup?.goalWeight)?.setup;
  const coachGoal = coachSetup?.goalWeight;
  const coachStart = coachSetup?.goalStart;
  const settings = useMemo(
    () =>
      ownSettings && coachGoal
        ? {
            ...ownSettings,
            goalWeight: coachGoal,
            startWeight: coachStart ?? ownSettings.startWeight,
          }
        : ownSettings,
    [ownSettings, coachGoal, coachStart],
  );

  // Without weigh-ins to show, their own cards say it.
  const hasError = (errorWeights && !!savedWeights) || errorSettings;
  const isFetching = fetchingWeights || fetchingSettings;
  const retry = () => {
    void Promise.all([refetchWeights(), refetchSettings()]);
  };
  const missingWeights: HomeOverviewProps['missing'] = savedWeights
    ? null
    : loadingWeights
      ? 'loading'
      : 'failed';

  // El aviso de su seguimiento es una fila más de «Hoy»: se espera para que la tarjeta no crezca al llegar.
  const loadingCheckins = useQueries({
    queries: (coaches.data ?? []).map((coach) => homeCheckinQuery(coach.linkId)),
    combine: (results) => results.some((r) => r.isLoading && r.failureCount === 0),
  });
  // Si la petición falla no se espera a sus reintentos: el Inicio no depende de tener entrenador.
  const waitingCoaches = coaches.isLoading && coaches.failureCount === 0;
  // Los entrenadores deciden qué Inicio toca: sin esperarlos, la pantalla cambiaba de forma al llegar.
  const waitingWorkout = useWorkoutTodayPending();
  // Waited for once. The cards below ask again for what failed: going back to grey each time that starts
  // would take them away, bring them back and ask again, for ever.
  const deciding = waitingWorkout || waitingCoaches || loadingCheckins;
  const [settled, setSettled] = useState(false);
  if (!deciding && !settled) setSettled(true);
  // The weigh-ins are not waited for: only their cards need them.
  const isLoading = (deciding && !settled) || loadingSettings;

  const focusHome =
    !!settings &&
    (!hasBodyTracking(settings.appModules) ||
      settings.weeklyGoal === 0 ||
      settings.startWeight === settings.goalWeight ||
      performance ||
      maintenance);
  // On a device that has not seen it yet, as soon as what decides it is in.
  const [lastShape] = useState(lastHomeShape);
  const focusSkeleton = lastShape ? lastShape === 'focus' : focusHome && !waitingCoaches;
  const focusRef = useRef<HTMLDivElement>(null);
  const tracksBody = hasBodyTracking(settings?.appModules);
  const whole = !isLoading && (!tracksBody || !missingWeights);
  useEffect(() => {
    if (!isLoading && settings) rememberHomeShape(focusHome ? 'focus' : 'weight');
    if (whole && focusHome) rememberFocusHeights(focusRef.current);
  }, [isLoading, whole, settings, focusHome]);

  const todayDateStr = useLocalToday();
  // La media de esta semana, de lunes a hoy. La del servidor es la de la última semana con datos.
  const weekWeights = weights.filter(
    (w: WeightEntry) => w.date >= mondayOf(todayDateStr) && w.date <= todayDateStr,
  );
  const weekAverage = weekWeights.length
    ? weekWeights.reduce((sum, w) => sum + w.weight, 0) / weekWeights.length
    : undefined;
  const todayEntry = weights.find((w: WeightEntry) => w.date === todayDateStr);
  const hasTodayWeight = !!todayEntry;
  // Without the health permission the profile carries filler weights, not this person's.
  const consents = useConsents();
  const fillerWeight =
    weights.length === 0 && consents.data?.consents?.HEALTH_DATA?.granted === false;
  // Never weighed, the field starts empty: the weight typed at sign-up is not today's.
  const recentWeight = weights.at(-1)?.weight;
  const gaining = (settings?.goalWeight ?? 0) > (recentWeight ?? settings?.startWeight ?? 0);

  // Previous day weight (last entry that is not today)
  const yesterdayWeight = weights.filter((w: WeightEntry) => w.date < todayDateStr).at(-1)?.weight;

  const weightChartData = useMemo(() => toWeightChartData(weights), [weights]);
  const weeks = useMemo(() => weightWeeks(weights), [weights]);
  const deltaData = useMemo(() => toWeeklyDeltaData(weeks), [weeks]);

  // Offline the queries wait without failing: with nothing saved, say it instead of a blank home.
  const unavailable = !settings && fetchStatus === 'paused';
  if (isLoading && !unavailable) {
    // The same cards the home will have, so nothing moves when the figures arrive.
    return (
      <div className={focusSkeleton ? 'home-focus' : 'home'}>
        <h1 className="page-title-desktop">Inicio</h1>
        {focusSkeleton ? <HomeFocusSkeleton /> : <HomeOverviewSkeleton />}
      </div>
    );
  }

  const showNutrition = settings ? hasNutrition(settings.appModules) : false;

  // Sin el módulo de peso y medidas, el inicio se centra en el entreno en vez de pedir el peso.
  if (settings && focusHome) {
    return (
      <div className="home-focus" ref={focusRef}>
        <h1 className="page-title-desktop">Inicio</h1>
        {/* What to do today leads; the numbers that explain how it is going come after. */}
        <div className="dashboard-focus">
          <aside className="dashboard-today" aria-label="Plan de hoy">
            <TodayCard showNutrition={showNutrition} />
          </aside>
          <div className="dashboard-focus-main">
            {tracksBody && missingWeights && (
              <FocusWeightWait failed={missingWeights === 'failed'}>
                <QueryErrorNotice retry={retry} pending={isFetching} />
              </FocusWeightWait>
            )}
            {tracksBody && !missingWeights && (
              <section className="card home-weight" id="peso-hoy">
                <header>
                  <h2>Peso</h2>
                  <p className="home-weight-facts">
                    {weekAverage && <span>Media {formatNumber(weekAverage, 1)}</span>}
                    {settings.goalWeight && !fillerWeight ? (
                      <span>Meta {formatNumber(settings.goalWeight, 1)}</span>
                    ) : null}
                  </p>
                </header>
                <QuickWeightCard
                  todayDateStr={todayDateStr}
                  todayWeight={todayEntry?.weight}
                  recentWeight={recentWeight}
                  yesterdayWeight={yesterdayWeight}
                  weights={weights}
                  hasTodayWeight={hasTodayWeight}
                  gaining={gaining}
                />
                {/* A line needs two weigh-ins; with fewer there is nothing to draw or filter. */}
                {weightChartData.length > 1 && (
                  <>
                    <Suspense fallback={<DashboardChartsSkeleton />}>
                      <WeightTrendChart data={weightChartData} height={200} />
                    </Suspense>
                    <Reveal className="home-weight-more" show="Cambio semanal" hide="Ocultar">
                      <Suspense fallback={<DashboardChartsSkeleton />}>
                        <WeeklyChangeChart data={deltaData} gaining={gaining} />
                      </Suspense>
                    </Reveal>
                  </>
                )}
              </section>
            )}
            {coaches.data
              ?.filter((coach) => coach.setup?.goal)
              .map((coach) => (
                <p key={coach.linkId} className="card home-goal">
                  <Target size={18} aria-label="Tu objetivo" />
                  <span>{coach.setup?.goal}</span>
                </p>
              ))}
          </div>
        </div>
      </div>
    );
  }

  if (!settings)
    return (
      <div className="home">
        <h1 className="page-title-desktop">Inicio</h1>
        <QueryErrorNotice retry={retry} pending={isFetching} />
      </div>
    );

  const currentWeight = recentWeight ?? settings.startWeight;
  const pace = weeklyPace(weeks);
  const effectiveRate =
    pref.mode === 'goal'
      ? Math.abs(settings.weeklyGoal ?? 0.5)
      : pref.mode === 'custom'
        ? Math.abs(pref.customRate)
        : Math.abs(pace);
  // At a real pace that goes away from the goal there is no date.
  const arrival =
    pref.mode === 'history' && pace * (settings.goalWeight - currentWeight) < 0
      ? ''
      : formatEstimate(calcEstimatedDate(currentWeight, settings.goalWeight, effectiveRate));

  const props = {
    todayDateStr,
    todayWeight: todayEntry?.weight,
    previousWeight: yesterdayWeight,
    currentWeight,
    weights,
    start: settings.startWeight,
    goal: settings.goalWeight,
    ownGoal: ownSettings?.goalWeight,
    missing: missingWeights,
    retry,
    retrying: isFetching,
    arrival,
    ratePicker: (
      <RatePicker
        rate={effectiveRate}
        pref={pref}
        onChange={updateRatePref}
        weeklyGoal={settings.weeklyGoal}
      />
    ),
    weeklyAverage: weekAverage,
    streak: weighInStreak(weights, todayDateStr),
    showNutrition,
    chart: (
      <Suspense fallback={<Skeleton className="h-[300px] w-full" />}>
        <WeightEvolution
          weights={weightChartData}
          deltas={deltaData}
          goalWeight={settings.goalWeight}
          gaining={settings.goalWeight > settings.startWeight}
          height={280}
        />
      </Suspense>
    ),
  };
  return (
    <div className="home">
      {hasError && <QueryErrorNotice retry={retry} pending={isFetching} />}
      <h1 className="page-title-desktop">Inicio</h1>
      <HomeOverview {...props} />
    </div>
  );
}
