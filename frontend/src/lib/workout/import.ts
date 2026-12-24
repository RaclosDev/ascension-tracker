import { SetType, Exercise, CompletedWorkout, WorkoutSet, WorkoutExercise } from './types';
import { uid } from '@/lib/utils';
import { BASE_EXERCISES, EXERCISE_CATALOG } from './exercises';
import { cleanDecimal, clockOf } from './format';
import { catalogIdOfHevy } from './hevyNames';
import { doseUnit, type DoseUnit } from './hold';

const MONTH_MAP: Record<string, number> = {
  ene: 0,
  jan: 0,
  enero: 0,
  january: 0,
  feb: 1,
  febrero: 1,
  february: 1,
  mar: 2,
  marzo: 2,
  march: 2,
  abr: 3,
  apr: 3,
  abril: 3,
  april: 3,
  may: 4,
  mayo: 4,
  jun: 5,
  junio: 5,
  june: 5,
  jul: 6,
  julio: 6,
  july: 6,
  ago: 7,
  aug: 7,
  agosto: 7,
  august: 7,
  sep: 8,
  sept: 8,
  septiembre: 8,
  september: 8,
  oct: 9,
  octubre: 9,
  october: 9,
  nov: 10,
  noviembre: 10,
  november: 10,
  dic: 11,
  dec: 11,
  diciembre: 11,
  december: 11,
};

const CUT_SHORT = 'El archivo está cortado. Vuelve a exportarlo desde Hevy.';

export function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let insideQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const nextChar = text[i + 1];

    // In the middle of a cell it is part of the text: «Salto 24" al cajón».
    if (char === '"' && (insideQuotes || !currentCell.trim())) {
      if (insideQuotes && nextChar === '"') {
        currentCell += '"';
        i++;
      } else {
        insideQuotes = !insideQuotes;
      }
    } else if (char === ',' && !insideQuotes) {
      currentRow.push(currentCell.trim());
      currentCell = '';
    } else if ((char === '\r' || char === '\n') && !insideQuotes) {
      if (char === '\r' && nextChar === '\n') {
        i++;
      }
      currentRow.push(currentCell.trim());
      currentCell = '';
      if (currentRow.some((c) => c.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
    } else {
      currentCell += char;
    }
  }

  if (insideQuotes) throw new Error(CUT_SHORT);
  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    if (currentRow.some((c) => c.length > 0)) {
      rows.push(currentRow);
    }
  }

  return rows;
}

export function parseHevyDate(dateStr: string): number {
  const invalidDate = () =>
    new Error(`Fecha de entrenamiento no válida: "${dateStr.slice(0, 80)}".`);
  if (!dateStr || !dateStr.trim()) throw invalidDate();
  const cleaned = dateStr.trim();
  const validateParts = (
    year: number,
    month: number,
    day: number,
    hour: number,
    minute: number,
    second = 0,
  ) => {
    const date = new Date(Date.UTC(year, month, day, hour, minute, second));
    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month ||
      date.getUTCDate() !== day ||
      date.getUTCHours() !== hour ||
      date.getUTCMinutes() !== minute ||
      date.getUTCSeconds() !== second
    )
      throw invalidDate();
  };

  // Format: "12 ene 2024, 18:30" or "12 Jan 2024, 18:30"
  const matchLocale = cleaned
    .toLowerCase()
    .match(/^(\d+)\s+([a-záéíóú]+)\s+(\d+),?\s+(\d+):(\d+)$/);
  if (matchLocale) {
    const [, day, monthStr, year, hour, minute] = matchLocale;
    const month = MONTH_MAP[monthStr.toLowerCase()];
    if (month === undefined) throw invalidDate();
    validateParts(Number(year), month, Number(day), Number(hour), Number(minute));
    return new Date(
      parseInt(year, 10),
      month,
      parseInt(day, 10),
      parseInt(hour, 10),
      parseInt(minute, 10),
    ).getTime();
  }

  const matchIso = cleaned.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (matchIso) {
    const [, year, month, day, hour = '0', minute = '0', second = '0'] = matchIso;
    validateParts(
      Number(year),
      Number(month) - 1,
      Number(day),
      Number(hour),
      Number(minute),
      Number(second),
    );
  }
  const parsedTimestamp = Date.parse(cleaned);
  if (Number.isFinite(parsedTimestamp)) return parsedTimestamp;
  throw invalidDate();
}

export function parseSetType(type: string): SetType {
  const norm = type ? type.trim().toLowerCase() : '';
  switch (norm) {
    case 'warmup':
      return 'warmup';
    case 'drop':
    case 'dropset':
      return 'drop';
    case 'failure':
      return 'failure';
    case 'normal':
    default:
      return 'normal';
  }
}

export function inferExerciseMetadata(title: string): {
  /** Null when the name does not say it: the athlete chooses it. */
  muscle: Exercise['muscle'] | null;
  equipment: Exercise['equipment'];
} {
  const normalizedTitle = title.trim().toLowerCase();

  // Equipment heuristics
  let equipment: Exercise['equipment'] = 'peso corporal';
  if (
    normalizedTitle.includes('barbell') ||
    normalizedTitle.includes('barra') ||
    normalizedTitle.includes('press banca')
  ) {
    equipment = 'barra';
  } else if (
    normalizedTitle.includes('dumbbell') ||
    normalizedTitle.includes('mancuerna') ||
    normalizedTitle.includes('mancuernas')
  ) {
    equipment = 'mancuernas';
  } else if (
    normalizedTitle.includes('machine') ||
    normalizedTitle.includes('maquina') ||
    normalizedTitle.includes('máquina') ||
    normalizedTitle.includes('smith') ||
    normalizedTitle.includes('multipower') ||
    normalizedTitle.includes('hack')
  ) {
    equipment = 'maquina';
  } else if (
    normalizedTitle.includes('cable') ||
    normalizedTitle.includes('polea') ||
    normalizedTitle.includes('cruce')
  ) {
    equipment = 'polea';
  }

  // Muscle heuristics
  let muscle: Exercise['muscle'] | null = null;
  if (/bench press|chest|push.?up|press banca|pectoral|\bpecho\b|flexiones/.test(normalizedTitle)) {
    muscle = 'pecho';
  } else if (
    normalizedTitle.includes('squat') ||
    normalizedTitle.includes('sentadilla') ||
    normalizedTitle.includes('prensa') ||
    normalizedTitle.includes('cuadriceps') ||
    normalizedTitle.includes('leg extension')
  ) {
    muscle = 'cuadriceps';
  } else if (
    normalizedTitle.includes('curl') &&
    !normalizedTitle.includes('leg') &&
    !normalizedTitle.includes('femoral')
  ) {
    muscle = 'biceps';
  } else if (
    normalizedTitle.includes('tricep') ||
    normalizedTitle.includes('tríceps') ||
    normalizedTitle.includes('press frances') ||
    normalizedTitle.includes('fondos')
  ) {
    muscle = 'triceps';
  } else if (
    normalizedTitle.includes('row') ||
    normalizedTitle.includes('remo') ||
    normalizedTitle.includes('pulldown') ||
    normalizedTitle.includes('jalon') ||
    normalizedTitle.includes('jalón') ||
    normalizedTitle.includes('dominadas') ||
    normalizedTitle.includes('pull-up') ||
    normalizedTitle.includes('pull up')
  ) {
    muscle = 'dorsales';
  } else if (
    normalizedTitle.includes('shoulder') ||
    normalizedTitle.includes('hombro') ||
    normalizedTitle.includes('overhead press') ||
    normalizedTitle.includes('press militar') ||
    normalizedTitle.includes('lateral raise') ||
    normalizedTitle.includes('elevaciones laterales')
  ) {
    muscle = 'hombros';
  } else if (
    normalizedTitle.includes('deadlift') ||
    normalizedTitle.includes('peso muerto') ||
    normalizedTitle.includes('hip thrust') ||
    normalizedTitle.includes('glute')
  ) {
    muscle = 'gluteos';
  } else if (
    normalizedTitle.includes('hamstring') ||
    normalizedTitle.includes('femoral') ||
    normalizedTitle.includes('leg curl')
  ) {
    muscle = 'femorales';
  } else if (
    normalizedTitle.includes('crunch') ||
    normalizedTitle.includes('abs') ||
    normalizedTitle.includes('abdomen') ||
    normalizedTitle.includes('plank')
  ) {
    muscle = 'abdominales';
  } else if (
    normalizedTitle.includes('running') ||
    normalizedTitle.includes('carrera') ||
    normalizedTitle.includes('treadmill') ||
    normalizedTitle.includes('cinta') ||
    normalizedTitle.includes('cycling') ||
    normalizedTitle.includes('bici') ||
    normalizedTitle.includes('cardio')
  ) {
    muscle = 'cardio';
  }

  return { muscle, equipment };
}

/** An own exercise to create; without a muscle, the athlete has yet to choose it. */
type ImportedExercise = Omit<Exercise, 'muscle'> & {
  muscle: Exercise['muscle'] | null;
  measure: 'REPS' | 'SECONDS' | 'MINUTES';
};
const MEASURE = { '': 'REPS', s: 'SECONDS', min: 'MINUTES' } as const;

export interface ParsedHevyImport {
  workouts: CompletedWorkout[];
  newCustomExercises: ImportedExercise[];
  /** The file says nothing of kilos or pounds. */
  withoutWeights: boolean;
  totalSets: number;
  firstDate: number | null;
  lastDate: number | null;
}

const KG_PER_LB = 0.45359237;
const KM_PER_MILE = 1.609344;
/** A figure of the file in the app's unit, rounded as one typed in the app. */
const amount = (text: string, factor = 1) => {
  const n = Number.parseFloat(text.replace(',', '.'));
  return cleanDecimal(n * factor);
};
/** «8» or «8.0»: whole repetitions. */
const whole = (text: string) => {
  const n = Math.round(Number.parseFloat(text.replace(',', '.')));
  return n > 0 ? String(n) : '';
};
/** Longer than this without a distance is not something held. */
const LONGEST_HOLD = 600;

const unitOf = (exercise: Exercise) =>
  doseUnit({
    exerciseId: exercise.id,
    exerciseName: exercise.name,
    muscle: exercise.muscle,
  });

export function parseHevyCsv(
  csvContent: string,
  catalog: Exercise[] = EXERCISE_CATALOG,
  currentCustomExercises: Exercise[] = [],
  base: Exercise[] = BASE_EXERCISES,
): ParsedHevyImport {
  const rows = parseCsvRows(csvContent);
  if (rows.length < 2) {
    throw new Error('El archivo CSV está vacío o no contiene filas de datos.');
  }

  const header = rows[0].map((h) => h.toLowerCase().trim());
  const colIndex = {
    title: header.indexOf('title'),
    startTime: header.indexOf('start_time'),
    endTime: header.indexOf('end_time'),
    description: header.indexOf('description'),
    exerciseTitle: header.indexOf('exercise_title'),
    supersetId: header.indexOf('superset_id'),
    exerciseNotes: header.indexOf('exercise_notes'),
    setType: header.indexOf('set_type'),
    weightKg: header.indexOf('weight_kg'),
    reps: header.indexOf('reps'),
    distanceKm: header.indexOf('distance_km'),
    durationSeconds: header.indexOf('duration_seconds'),
    rpe: header.indexOf('rpe'),
  };
  // The export goes in the units of the account.
  const weightLbs = header.indexOf('weight_lbs');
  const distanceMiles = header.indexOf('distance_miles');

  if (colIndex.exerciseTitle === -1 || colIndex.startTime === -1) {
    throw new Error(
      'Formato CSV de Hevy no reconocido. Faltan las columnas start_time o exercise_title.',
    );
  }

  // Saved without its last cells, that workout would then pass for the whole one.
  if (rows[rows.length - 1].length < header.length) throw new Error(CUT_SHORT);

  const workoutsMap = new Map<string, CompletedWorkout>();
  const newCustomExercises: ImportedExercise[] = [];
  const exerciseIdByName = new Map<string, string>();

  /** What each exercise counts, by what the file has of it. */
  const counted = new Map<string, { reps: boolean; far: boolean; seconds: number }>();
  for (const row of rows.slice(1)) {
    const name = (row[colIndex.exerciseTitle] ?? '').trim().toLowerCase();
    const seen = counted.get(name) ?? { reps: false, far: false, seconds: 0 };
    counted.set(name, {
      reps: seen.reps || !!whole(row[colIndex.reps] ?? ''),
      far:
        seen.far ||
        Number(amount(row[colIndex.distanceKm] ?? '')) > 0 ||
        Number(amount(row[distanceMiles] ?? '')) > 0,
      seconds: Math.max(seen.seconds, Number(whole(row[colIndex.durationSeconds] ?? ''))),
    });
  }
  /** Minutes in one counted by repetitions, or the other way round, would not be read. */
  const fits = (exercise: Exercise, name: string) => {
    const { reps = false, seconds = 0 } = counted.get(name) ?? {};
    return unitOf(exercise) === '' ? reps || !seconds : !reps;
  };
  const unitById = new Map<string, DoseUnit>();

  const getExerciseId = (rawTitle: string): string => {
    const title = rawTitle.trim();
    const normalized = title.toLowerCase();

    if (exerciseIdByName.has(normalized)) {
      return exerciseIdByName.get(normalized)!;
    }

    const found = (exercise: Exercise) => {
      exerciseIdByName.set(normalized, exercise.id);
      unitById.set(exercise.id, unitOf(exercise));
      return exercise.id;
    };

    // An own one first: what was imported before under that name is in it.
    const customMatch = currentCustomExercises.find((e) => e.name.toLowerCase() === normalized);
    if (customMatch) return found(customMatch);

    // The catalogue keeps the English names in nameEn.
    const known = catalogIdOfHevy(title);
    const listed = [...base, ...catalog];
    const match =
      listed.find((e) => e.name.toLowerCase() === normalized) ??
      listed.find((e) => e.id === known) ??
      listed.find((e) => e.nameEn?.toLowerCase() === normalized);
    const catalogMatch = listed.find((e) => e.id === match?.duplicateOf) ?? match;
    if (catalogMatch && fits(catalogMatch, normalized)) return found(catalogMatch);

    const newlyCreated = newCustomExercises.find((e) => e.name.toLowerCase() === normalized);
    if (newlyCreated) {
      exerciseIdByName.set(normalized, newlyCreated.id);
      return newlyCreated.id;
    }

    const { muscle, equipment } = inferExerciseMetadata(title);
    const { reps = false, far = false, seconds = 0 } = counted.get(normalized) ?? {};
    const unit: DoseUnit =
      reps || (!far && !seconds)
        ? ''
        : far || muscle === 'cardio' || seconds > LONGEST_HOLD
          ? 'min'
          : 's';
    const newEx: ImportedExercise = {
      id: uid(),
      name: title.trim().substring(0, 100),
      muscle,
      equipment,
      custom: true,
      measure: MEASURE[unit],
    };
    newCustomExercises.push(newEx);
    unitById.set(newEx.id, unit);
    exerciseIdByName.set(normalized, newEx.id);
    return newEx.id;
  };

  let totalSets = 0;
  let firstDate: number | null = null;
  let lastDate: number | null = null;

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const getVal = (idx: number) => (idx !== -1 && row[idx] ? row[idx] : '');

    const title = getVal(colIndex.title) || 'Entrenamiento importado';
    const startTimeRaw = getVal(colIndex.startTime);
    const endTimeRaw = getVal(colIndex.endTime);
    const description = getVal(colIndex.description);
    const exerciseTitle = getVal(colIndex.exerciseTitle);
    const supersetId = getVal(colIndex.supersetId);
    const exerciseNotes = getVal(colIndex.exerciseNotes);
    const setTypeRaw = getVal(colIndex.setType);
    const weight = amount(getVal(colIndex.weightKg)) || amount(getVal(weightLbs), KG_PER_LB);
    const reps = getVal(colIndex.reps);
    const distance =
      amount(getVal(colIndex.distanceKm)) || amount(getVal(distanceMiles), KM_PER_MILE);
    const seconds = whole(getVal(colIndex.durationSeconds));
    const rpe = getVal(colIndex.rpe);
    // Written down as 0 it is a missed lift; left empty, it says nothing.
    const missed = Number.parseFloat(reps) === 0 && !seconds && !(Number(distance) > 0);

    if (!exerciseTitle && !startTimeRaw) continue;

    const startedAt = parseHevyDate(startTimeRaw);
    const finishedAt = endTimeRaw ? parseHevyDate(endTimeRaw) : startedAt + 3600000;
    if (finishedAt < startedAt)
      throw new Error(`La fecha de fin es anterior al inicio en la fila ${i + 1}.`);

    if (firstDate === null || startedAt < firstDate) firstDate = startedAt;
    if (lastDate === null || startedAt > lastDate) lastDate = startedAt;

    const workoutKey = `${title}_${startTimeRaw}`;
    let workout = workoutsMap.get(workoutKey);

    if (!workout) {
      workout = {
        id: uid(),
        name: title.trim().substring(0, 100),
        startedAt,
        finishedAt,
        notes: description.trim().substring(0, 500),
        exercises: [],
      };
      workoutsMap.set(workoutKey, workout);
    }

    const exerciseId = getExerciseId(exerciseTitle || 'Ejercicio importado');

    let currentExerciseBlock: WorkoutExercise | null =
      workout.exercises.length > 0 ? workout.exercises[workout.exercises.length - 1] : null;

    if (!currentExerciseBlock || currentExerciseBlock.exerciseId !== exerciseId) {
      currentExerciseBlock = {
        id: uid(),
        exerciseId,
        notes: exerciseNotes.trim().substring(0, 500),
        supersetId: supersetId ? `superset_${supersetId}` : undefined,
        sets: [],
      };
      workout.exercises.push(currentExerciseBlock);
    }

    // Something held keeps its seconds where the repetitions go; the rest, as a clock reads them.
    const held = unitById.get(exerciseId) === 's' && !whole(reps);
    const newSet: WorkoutSet = {
      id: uid(),
      type: parseSetType(setTypeRaw),
      weight: weight.substring(0, 20),
      reps: held ? seconds : missed ? '0' : whole(reps),
      distance: distance.substring(0, 20),
      duration: seconds && !held ? clockOf(Number(seconds) / 60) : '',
      rpe: rpe.substring(0, 20),
      completed: true,
    };

    currentExerciseBlock.sets.push(newSet);
    totalSets++;
  }

  const workouts = Array.from(workoutsMap.values());
  return {
    workouts,
    newCustomExercises,
    withoutWeights: colIndex.weightKg === -1 && weightLbs === -1,
    totalSets,
    firstDate,
    lastDate,
  };
}
