import { normalizeString } from './format';
import { EQUIPMENT_OPTIONS } from './equipmentOptions';
import { MUSCLE_LABEL, type Exercise, type MuscleGroup } from './types';

/**
 * One search for every exercise picker. Names and their synonyms weigh more than
 * muscle or equipment, an exact name beats a partial one, small typos still match
 * ("facepool" finds "Face pull") and rare catalogue entries only show up when
 * searched for, below the common ones.
 */

interface Haystack {
  /** Words of the name shown (or the user's own alias for it). */
  shownTokens: string[];
  names: string[];
  compactNames: string[];
  nameTokens: string[];
  metaTokens: string[];
}

const cache = new WeakMap<Exercise, Map<string, Haystack>>();

const compact = (text: string) => text.replace(/[^a-z0-9]/g, '');
const tokens = (text: string) => text.split(/[^a-z0-9]+/).filter(Boolean);
/** "poleas" → "polea", "cruces" → "cruce": plural and singular find each other. */
const stem = (word: string) =>
  word.length > 4 && word.endsWith('es')
    ? word.slice(0, -2)
    : word.length > 3 && word.endsWith('s')
      ? word.slice(0, -1)
      : word;

const EQUIPMENT_LABEL = new Map(EQUIPMENT_OPTIONS.map((option) => [option.id, option.label]));

/** Words people use that the catalogue spells another way. */
const SYNONYMS: Record<string, string[]> = {
  estocada: ['zancada', 'lunge'],
  desplante: ['zancada', 'lunge'],
  pantorrilla: ['gemelo', 'calf'],
  lagartija: ['flexion', 'push'],
  isquio: ['femoral'],
  isquiotibial: ['femoral'],
  estiramiento: ['stretch'],
  estirar: ['stretch'],
  movilidad: ['stretch'],
  dorsal: ['jalon', 'dominada', 'remo'],
  cuerda: ['comba', 'rope'],
  trapecio: ['shrug'],
  talon: ['gemelo', 'calf'],
  talone: ['gemelo', 'calf'],
  gluteo: ['hip', 'puente'],
  resistance: ['banda', 'band'],
  cierre: ['cerrado', 'estrecho'],
  cerrado: ['estrecho'],
};

function haystack(ex: Exercise, alias?: string): Haystack {
  let byAlias = cache.get(ex);
  if (!byAlias) {
    byAlias = new Map();
    cache.set(ex, byAlias);
  }
  const key = alias ?? '';
  const hit = byAlias.get(key);
  if (hit) return hit;
  const names = [alias, ex.name, ex.nameEn, ...(ex.searchTerms ?? [])]
    .filter((name): name is string => !!name)
    .map(normalizeString);
  const meta = normalizeString(
    [
      MUSCLE_LABEL[ex.muscle] ?? '',
      ex.equipment,
      EQUIPMENT_LABEL.get(ex.equipment) ?? '',
      ...(ex.tags ?? []),
    ].join(' '),
  );
  const built: Haystack = {
    shownTokens: tokens(normalizeString(alias ?? ex.name)),
    names,
    compactNames: names.map(compact),
    nameTokens: [...new Set(names.flatMap(tokens))],
    metaTokens: [...new Set(tokens(meta))],
  };
  byAlias.set(key, built);
  return built;
}

/** Levenshtein distance, giving up early once it exceeds `max`. */
function withinDistance(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return false;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
      rowMin = Math.min(rowMin, current[j]);
    }
    if (rowMin > max) return false;
    previous = current;
  }
  return previous[b.length] <= max;
}

const tolerance = (word: string) => (word.length >= 8 ? 2 : word.length >= 5 ? 1 : 0);

/** Words that say nothing about the exercise: "press de banca con pausa". */
const FILLER = new Set([
  'de',
  'del',
  'con',
  'en',
  'a',
  'al',
  'la',
  'el',
  'los',
  'las',
  'y',
  'para',
  'the',
  'with',
  'on',
]);

/** The typed word, its singular and its synonyms. */
function forms(word: string) {
  const singular = stem(word);
  return [...new Set([word, singular, ...(SYNONYMS[singular] ?? []), ...(SYNONYMS[word] ?? [])])];
}

/** Words about the technique, not the exercise. */
const TECHNIQUE = new Set([
  'pausa',
  'pausado',
  'pausada',
  'excentrica',
  'excentrico',
  'excentricas',
  'lento',
  'lenta',
  'tempo',
  'explosivo',
  'explosiva',
  'estricto',
  'estricta',
  'strict',
  'paused',
  'controlado',
]);

/** A word matches a token when it starts it: "pino" finds "pino", not "supino". A
 * single letter ("v up", "remo en t") has to be the whole token. */
const inTokens = (word: string, list: string[]) =>
  forms(word).some((form) =>
    list.some((token) =>
      form.length === 1 ? token === form : token.startsWith(form) || stem(token) === form,
    ),
  );

const inNames = (word: string, hay: Haystack) => inTokens(word, hay.nameTokens);

/** Equipment words are never typos of something else: "banda" is not "banca". */
const EXACT_WORDS = new Set(
  EQUIPMENT_OPTIONS.flatMap((option) => tokens(normalizeString(`${option.id} ${option.label}`))),
);

/** Words for a muscle or a body part, and the muscles they cover. */
const LEGS: MuscleGroup[] = [
  'cuadriceps',
  'femorales',
  'gluteos',
  'gemelos',
  'abductores',
  'aductores',
];
const MUSCLE_WORDS: Record<string, MuscleGroup[]> = {
  pecho: ['pecho'],
  pectoral: ['pecho'],
  chest: ['pecho'],
  espalda: ['dorsales', 'espalda_alta', 'lumbares'],
  back: ['dorsales', 'espalda_alta', 'lumbares'],
  dorsal: ['dorsales'],
  lat: ['dorsales'],
  lumbar: ['lumbares'],
  trapecio: ['trapecios'],
  romboide: ['espalda_alta'],
  romboid: ['espalda_alta'],
  trap: ['trapecios'],
  cuadricep: ['cuadriceps'],
  cuadriceps: ['cuadriceps'],
  quad: ['cuadriceps'],
  femoral: ['femorales'],
  isquio: ['femorales'],
  isquiotibial: ['femorales'],
  hamstring: ['femorales'],
  gluteo: ['gluteos'],
  glute: ['gluteos'],
  gemelo: ['gemelos'],
  pantorrilla: ['gemelos'],
  calf: ['gemelos'],
  calve: ['gemelos'],
  calv: ['gemelos'],
  glut: ['gluteos'],
  abductor: ['abductores'],
  aductor: ['aductores'],
  hombro: ['hombros'],
  deltoide: ['hombros'],
  deltoid: ['hombros'],
  delt: ['hombros'],
  shoulder: ['hombros'],
  bicep: ['biceps'],
  biceps: ['biceps'],
  tricep: ['triceps'],
  triceps: ['triceps'],
  antebrazo: ['antebrazos'],
  forearm: ['antebrazos'],
  abdominal: ['abdominales'],
  abdomen: ['abdominales'],
  abdominale: ['abdominales'],
  ab: ['abdominales'],
  abs: ['abdominales'],
  core: ['abdominales'],
  pierna: LEGS,
  leg: LEGS,
  brazo: ['biceps', 'triceps', 'antebrazos'],
  arm: ['biceps', 'triceps', 'antebrazos'],
  cardio: ['cardio'],
};

/** The muscles asked for when every word names one ("piernas", "pecho y triceps"). */
function muscleGroups(words: string[]): Set<string> | null {
  const groups = words.map((word) => MUSCLE_WORDS[word] ?? MUSCLE_WORDS[stem(word)]);
  if (groups.length === 0 || groups.some((group) => !group)) return null;
  return new Set(groups.flat());
}

const STRETCH_WORDS = new Set(['estiramiento', 'estirar', 'stretch', 'movilidad', 'yoga']);
const isStretch = (ex: Exercise) =>
  /^(estiramiento|rodillo de espuma|postura)/.test(normalizeString(ex.name));

/** "band", "banda", "goma"... → the equipment they name. */
const EQUIPMENT_WORDS = new Map<string, string>([
  ...EQUIPMENT_OPTIONS.flatMap((option) =>
    tokens(normalizeString(`${option.id} ${option.label}`))
      .filter((word) => !FILLER.has(word))
      .map((word) => [stem(word), option.id] as [string, string]),
  ),
  ['band', 'banda'],
  ['goma', 'banda'],
  ['dumbbell', 'mancuernas'],
  ['barbell', 'barra'],
  ['cable', 'polea'],
  ['kettlebell', 'kettlebell'],
  ['smith', 'multipower'],
]);

function fuzzyWord(word: string, hay: Haystack) {
  if (EXACT_WORDS.has(word) || EXACT_WORDS.has(stem(word))) return false;
  const max = tolerance(word);
  if (max === 0) return false;
  const target = stem(word);
  return (
    hay.nameTokens.some((token) => withinDistance(target, stem(token), max)) ||
    hay.compactNames.some((name) => withinDistance(word, name, max))
  );
}

/** 0 means no match; higher is a better match. */
export function scoreExercise(ex: Exercise, query: string, alias?: string): number {
  const q = normalizeString(query.trim());
  if (!q) return 1;
  const hay = haystack(ex, alias);
  const typed = tokens(q);
  const meaningful = typed.filter((word) => !FILLER.has(word));
  const all = meaningful.length > 0 ? meaningful : typed;
  // How it is done ("con pausa", "excéntrica") doesn't change the exercise: when the
  // name doesn't say it, it still shows, a little below the variant that does.
  const dropped = all.filter((word) => TECHNIQUE.has(word) && !inNames(word, hay));
  const words =
    dropped.length > 0 && dropped.length < all.length
      ? all.filter((word) => !dropped.includes(word))
      : all;
  const qCompact = compact(q);

  let score = 0;
  if (hay.names.some((name) => name === q || compact(name) === qCompact)) score = 100;
  else if (normalizeString(alias ?? ex.name).startsWith(q)) score = 80;
  // One loose word ("dead", "bench") is too little to trust another name's start:
  // "dead bug" is not what someone typing "dead" wants first.
  else if (typed.length > 1 && hay.names.some((name) => name.startsWith(q))) score = 75;
  else if (
    qCompact.length >= 6
      ? hay.compactNames.some((name) => name.includes(qCompact))
      : compact(normalizeString(alias ?? ex.name)).startsWith(qCompact)
  )
    score = 70;
  // The name on screen beats an English name or an alias: "hammer" lists the Hammer
  // machines before a dumbbell press whose English name says "hammer".
  else if (words.every((word) => inTokens(word, hay.shownTokens))) score = 65;
  else if (words.every((word) => inNames(word, hay))) score = 60;
  else if (words.every((word) => inNames(word, hay) || inTokens(word, hay.metaTokens))) score = 40;
  else if (
    words.every(
      (word) => inNames(word, hay) || inTokens(word, hay.metaTokens) || fuzzyWord(word, hay),
    )
  )
    score = 20;
  else if (words.length >= 2) {
    // A word the catalogue doesn't know ("pausa", "deficit") still shows the movement,
    // as long as most of what was typed matches its name.
    const known = words.filter((word) => inNames(word, hay) || fuzzyWord(word, hay));
    const letters = (list: string[]) => list.reduce((sum, word) => sum + word.length, 0);
    // Half a match is not enough: "viking press" shouldn't list every press. Numbers
    // ("hiperextension 45") don't count against it.
    const counted = words.filter((word) => !/^\d+$/.test(word));
    const knownWords = counted.filter((word) => known.includes(word));
    // The longer the words it knows, the better the guess.
    // Two known words out of four still say which movement it is: "sentadilla frontal
    // agarre cruzado" shows the front squat.
    const ratio = counted.length > 0 ? knownWords.length / counted.length : 0;
    if (ratio > 0.5 || (ratio === 0.5 && knownWords.length >= 2))
      score = 10 + Math.round((5 * letters(known)) / letters(words));
  }

  // "pecho", "piernas", "core": the exercises for that muscle, not every name that
  // happens to contain the word ("Jalón al pecho").
  const groups = muscleGroups(words);
  // Rare entries never answer a muscle: "quads" is not the hidden stretch called "Quads".
  if (groups && ex.hidden) return 0;
  if (groups) {
    // The usual ones first, taking turns between muscles ("piernas": squat, Romanian
    // deadlift, hip thrust, calf raise, then the second of each...).
    if (groups.has(ex.muscle)) score = ex.rank ? 67 + (50 - Math.min(ex.rank, 49)) / 100 : 66;
    else if (score > 0) score = Math.min(score, 30);
  }

  if (score === 0) return 0;
  if (words !== all) score -= 3;
  // Naming the equipment favours it: "resistance band" puts the band exercises before
  // a barbell bench press "con bandas".
  if (words.some((word) => EQUIPMENT_WORDS.get(stem(word)) === ex.equipment)) score += 3;
  if (ex.hidden) {
    // Rare entries only answer to a real name match, never to a typo or a muscle word.
    if (score < 60 || q.length < 3) return 0;
    return score - 30;
  }
  return score;
}

/** Whether an exercise belongs in a list before anything is typed. */
export const isListed = (ex: Exercise) => !ex.hidden && !ex.duplicateOf;

/**
 * Exercises matching `query`, best first. Without a query, the listed ones in their
 * original order. `tieBreak` orders equal scores (last used, favourites...).
 */
export function searchExercises<T extends Exercise>(
  list: readonly T[],
  query: string,
  options: {
    aliases?: Record<string, string>;
    tieBreak?: (a: T, b: T) => number;
  } = {},
): T[] {
  const { aliases = {}, tieBreak } = options;
  if (!query.trim()) {
    const listed = list.filter(isListed);
    return tieBreak ? [...listed].sort(tieBreak) : listed;
  }
  const hits = list
    .filter((ex) => !ex.duplicateOf)
    .map((ex) => ({ ex, score: scoreExercise(ex, query, aliases[ex.id]) }))
    .filter((hit) => hit.score > 0);
  // Once something matches by name, loose matches (only the equipment, a typo, half
  // the words) are noise: "trap bar" shouldn't list every barbell exercise.
  const best = Math.max(0, ...hits.map((hit) => hit.score));
  const floor = best >= 60 ? 60 : best >= 40 ? 40 : best;
  // Rare entries only fill in when the common catalogue has little to offer, unless
  // their own name is exactly what was typed.
  const common = hits.filter((hit) => !hit.ex.hidden && hit.score >= 40).length;
  // Searching a muscle ("isquios") means training it: stretches go last, unless asked for.
  const stretchLast = !tokens(normalizeString(query)).some((word) => STRETCH_WORDS.has(word));
  const rank = (ex: Exercise) => (stretchLast && isStretch(ex) ? 1 : 0);
  return hits
    .filter((hit) => hit.score >= floor)
    .filter((hit) => !hit.ex.hidden || common < 3 || hit.score >= 70)
    .sort(
      (a, b) =>
        rank(a.ex) - rank(b.ex) || b.score - a.score || (tieBreak ? tieBreak(a.ex, b.ex) : 0),
    )
    .map((hit) => hit.ex);
}
