import type { Exercise } from './types';
export { useExerciseCatalog } from './catalog-query';

export let EXERCISE_CATALOG: Exercise[] = [];
export let BASE_EXERCISES: Exercise[] = [];

/**
 * The worker keeps the catalogue as it goes by, but on the first visit it is not in charge yet: without
 * asking again, whoever installs the app and goes down to the gym could not finish a workout there.
 */
function keepForOffline() {
  if (!('serviceWorker' in navigator) || navigator.serviceWorker.controller) return;
  navigator.serviceWorker.addEventListener(
    'controllerchange',
    () => {
      for (const file of ['/exercises.json', '/exercises-base.json'])
        void fetch(file).catch(() => undefined);
    },
    { once: true },
  );
}

export const fetchExerciseCatalog = async () => {
  if (EXERCISE_CATALOG.length > 0 && BASE_EXERCISES.length > 0) return EXERCISE_CATALOG;

  const [res, baseRes] = await Promise.all([
    fetch('/exercises.json'),
    fetch('/exercises-base.json').catch(() => null),
  ]);

  EXERCISE_CATALOG = await res.json();
  if (baseRes) {
    BASE_EXERCISES = await baseRes.json();
  }
  keepForOffline();

  return EXERCISE_CATALOG;
};

export function getExerciseMap(custom: Exercise[] = [], catalog: Exercise[] = EXERCISE_CATALOG) {
  const map = new Map<string, Exercise>();
  for (const ex of BASE_EXERCISES) map.set(ex.id, ex);
  for (const ex of catalog) map.set(ex.id, ex);
  for (const customEx of custom) map.set(customEx.id, customEx);
  return map;
}

/** Held, not repeated: what is written down of a plank is its seconds. */
export const isHold = (name = '') =>
  /^(plancha|planche|hollow hold|arch hold|l-sit)\b|isom[eé]tric/i.test(name) &&
  !/din[aá]mica|giro|toque|saltos|sierra|p[aá]jaro|limpiaparabrisas/i.test(name);
