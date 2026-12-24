import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocalToday } from './use-local-today';

/** Lo que cambia con el día o desde otro dispositivo, y se ve en las pantallas del atleta. */
const LIVE_KEYS = new Set([
  'weights',
  'dashboard',
  'settings',
  'trackingWeeks',
  'nutritionData',
  'nutrition',
  'coaching',
  'recentWorkouts',
]);
const AWAY_MS = 60 * 1000;

/**
 * La app instalada no se recarga al volver a ella: horas después seguía enseñando la racha, la media y
 * la semana de cuando se dejó. Al volver tras un rato, o al cambiar el día, se pide otra vez lo que
 * hay en pantalla; mientras llega se ve lo anterior.
 */
export function useRefreshOnReturn(enabled: boolean): void {
  const queryClient = useQueryClient();
  const today = useLocalToday();
  const shownDay = useRef(today);

  useEffect(() => {
    if (!enabled) return;
    const refresh = () =>
      void queryClient.invalidateQueries({
        predicate: ({ queryKey }) => LIVE_KEYS.has(String(queryKey[0])),
      });
    if (shownDay.current !== today) {
      shownDay.current = today;
      refresh();
    }
    let leftAt = Date.now();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') leftAt = Date.now();
      else if (Date.now() - leftAt > AWAY_MS) refresh();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [enabled, today, queryClient]);
}
