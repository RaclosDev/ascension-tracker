import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useClientCustomExercises, type CoachClient } from '../../lib/coach/api';
import { usePrefetchClientCheckins } from '../../lib/coach/checkins';
import { useClientAssignments, useCoachPrograms } from '../../lib/coach/coachPrograms';
import { useLibraryItems } from '../../lib/coach/library';
import { useCoachNutritionPlan } from '../../lib/coach/nutritionPlan';
import { shiftWeek, useCoachWeek, weekDate } from '../../lib/coach/weeks';
import { athleteSections } from '../../utils/routePreload';

function WarmTraining({ linkId }: { linkId: string }) {
  useClientAssignments(linkId);
  useCoachWeek(linkId, shiftWeek(weekDate(), 1));
  useCoachPrograms();
  useLibraryItems();
  useClientCustomExercises(linkId);
  return null;
}

function WarmNutrition({ linkId }: { linkId: string }) {
  useCoachNutritionPlan(linkId);
  return null;
}

function WarmCheckins({ linkId }: { linkId: string }) {
  usePrefetchClientCheckins(linkId);
  return null;
}

/**
 * Loads the code and the data of the athlete's other sections once the one on screen has its own, so
 * opening a tab for the first time paints from cache instead of waiting for a chunk and its requests.
 */
export function AthleteWarmup({ link }: { link: CoachClient }) {
  const [ready, setReady] = useState(false);
  const queryClient = useQueryClient();
  useEffect(() => {
    if (import.meta.env.MODE === 'test') return;
    const started = Date.now();
    let timer = 0;
    const warm = () => {
      // What the coach is waiting for goes first: together, these took its place in the queue.
      const busy = queryClient.isFetching() || document.querySelector('main [aria-busy=true]');
      if (busy && Date.now() - started < 5000) {
        timer = window.setTimeout(warm, 150);
        return;
      }
      setReady(true);
      for (const load of Object.values(athleteSections)) void load().catch(() => {});
    };
    timer = window.setTimeout(warm, 300);
    return () => window.clearTimeout(timer);
  }, [queryClient]);
  if (!ready) return null;
  const { linkId, permissions, setup } = link;
  return (
    <>
      <WarmCheckins linkId={linkId} />
      {permissions.training && <WarmTraining linkId={linkId} />}
      {permissions.nutrition && setup?.services.nutrition !== false && (
        <WarmNutrition linkId={linkId} />
      )}
    </>
  );
}
