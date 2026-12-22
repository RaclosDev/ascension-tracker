/** Held, not repeated: what is written down of a plank is its seconds. */
const isHold = (name = '') =>
  /^(plancha|planche|hollow hold|arch hold|l-sit)\b|isom[eé]tric/i.test(name) &&
  !/din[aá]mica|giro|toque|saltos|sierra|p[aá]jaro|limpiaparabrisas/i.test(name);

const CARDIO_IDS = new Set(
  '3220 3672 3360 1160 2331 1201 2139 3636 0501 3224 2612 0630 3638 3552 0685 0684 3219 3222 3656 3361 2142 3671 3223 2138 0798 3318 2141 3655 3666 2311 3637'.split(
    ' ',
  ),
);
/** Prescribed and logged in minutes and kilometres; an own exercise is known by its name. */
const isCardio = (id: string, name = '') =>
  id.startsWith('base-cardio-') ||
  (id.startsWith('ex-')
    ? CARDIO_IDS.has(id.slice(3))
    : /^(correr|carrera|caminar|caminata|trote|cardio|bici|spinning|el[ií]ptica|remo erg|nadar|nataci[oó]n|cinta|skierg|comba)/i.test(
        name,
      ));

export type DoseUnit = '' | 's' | 'min';
/** What the figure after the «×» counts: repetitions, seconds held or minutes. */
export const doseUnit = (exercise: {
  exerciseId: string;
  exerciseName?: string | null;
  muscle?: string;
}): DoseUnit =>
  // An own exercise says it in its id, chosen when it was made; the rest are known by what they are.
  exercise.exerciseId.startsWith('reps-')
    ? ''
    : exercise.exerciseId.startsWith('s-')
      ? 's'
      : exercise.exerciseId.startsWith('min-') || exercise.muscle === 'cardio'
        ? 'min'
        : guessUnit(exercise);
const guessUnit = (exercise: { exerciseId: string; exerciseName?: string | null }): DoseUnit =>
  isCardio(exercise.exerciseId, exercise.exerciseName ?? '')
    ? 'min'
    : isHold(exercise.exerciseName ?? '')
      ? 's'
      : '';
/** The most of each that one set can ask for. */
export const DOSE_MAX: Record<DoseUnit, number> = { '': 100, s: 600, min: 600 };
