import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns';
import type { CoachClient, PendingInvitation } from '../../../lib/coach/api';
import type {
  Program,
  ProgramAssignment,
  ProgramDay,
  ProgramExercise,
  ProgramSummary,
} from '../../../lib/coach/coachPrograms';
import type { Checkin } from '../../../lib/coach/checkins';
import type { ClientStatus } from '../../../lib/coach/clientStatus';
import type { LibraryItem } from '../../../lib/coach/library';
import type { ProfessionalSettings } from '../../../lib/coach/professionalSettings';
import type { ProgramSession } from '../../../lib/coach/sessions';
import type { SavedWeek } from '../../../lib/coach/weeks';
import type { CompletedWorkout } from '../../../lib/workout/types';
import type { WeekSummary } from '../../../types/api';
import { shiftWeek, weekDate } from '../../../lib/coach/weeks';

export const tourWeek = weekDate();
const tourLastWeek = shiftWeek(tourWeek, -1);
export const tourNextWeek = shiftWeek(tourWeek, 1);
const today = format(new Date(), 'yyyy-MM-dd');
const dayOf = (week: string, dayIndex: number) =>
  format(addDays(parseISO(week), dayIndex - 1), 'yyyy-MM-dd');

/** Last day Carla logged anything: the coach sees her as inactive since then. */
export const carlaLastLog = dayOf(tourLastWeek, 2);
export function carlaIdleDays() {
  return differenceInCalendarDays(parseISO(today), parseISO(carlaLastLog));
}

function exercise(
  exerciseId: string,
  exerciseName: string,
  sets: number,
  reps: [number, number],
  rpe: number | null,
  kg: number | null,
  rest: number,
  notes: string | null = null,
): ProgramExercise {
  return {
    exerciseId,
    exerciseName,
    sets,
    repsMin: reps[0],
    repsMax: reps[1],
    targetRpe: rpe,
    targetRir: null,
    restSeconds: rest,
    loadHint: null,
    supersetGroup: null,
    notes,
    prescription: kg === null ? null : { load: { mode: 'KG', amount: kg, unit: 'TOTAL' } },
  };
}

const squat = (kg: number) =>
  exercise(
    'base-cuadriceps-sentadilla-libre-barra',
    'Sentadilla Libre con Barra',
    3,
    [5, 5],
    8,
    kg,
    180,
    'Misma profundidad en todas las series.',
  );
const bench = (kg: number) =>
  exercise(
    'base-pecho-press-de-pecho-plano-barra',
    'Press de Banca con Barra',
    4,
    [5, 5],
    8,
    kg,
    180,
    'Pausa de un segundo en el pecho.',
  );
const deadlift = (kg: number) =>
  exercise(
    'base-lumbares-peso-muerto-tradicional-barra',
    'Peso Muerto Tradicional con Barra',
    3,
    [4, 4],
    8,
    kg,
    210,
  );

function strengthWeek(week: number, add: number): ProgramDay[] {
  return [
    {
      week,
      dayIndex: 1,
      name: 'Sentadilla y accesorios',
      notes: 'Calentamiento progresivo hasta la primera serie.',
      exercises: [
        squat(80 + add),
        exercise(
          'base-cuadriceps-prensa-de-piernas-maquina',
          'Prensa de Piernas en Máquina',
          3,
          [10, 12],
          7,
          120,
          120,
        ),
        exercise(
          'base-femorales-curl-femoral-tumbado-maquina',
          'Curl Femoral Tumbado en Máquina',
          3,
          [12, 15],
          null,
          null,
          90,
        ),
      ],
    },
    {
      week,
      dayIndex: 3,
      name: 'Press de banca y tirón',
      notes: null,
      exercises: [
        bench(50 + add / 2),
        exercise(
          'base-espalda_alta-remo-con-barra-barra',
          'Remo con Barra',
          4,
          [8, 10],
          7,
          45,
          120,
        ),
        exercise(
          'base-hombros-press-militar-barra',
          'Press Militar Sentado con Barra',
          3,
          [8, 10],
          7,
          30,
          120,
        ),
      ],
    },
    {
      week,
      dayIndex: 5,
      name: 'Peso muerto',
      notes: 'Si la espalda llega cargada, quita la última serie.',
      exercises: [
        deadlift(105 + add),
        exercise(
          'base-femorales-peso-muerto-rumano-barra',
          'Peso Muerto Rumano con Barra',
          3,
          [8, 8],
          7,
          70,
          150,
        ),
        exercise('base-dorsales-dominadas-peso-corporal', 'Dominadas', 3, [6, 8], 8, null, 120),
        exercise('base-abdominales-plancha-peso-corporal', 'Plancha', 3, [1, 1], null, null, 60),
      ],
    },
  ];
}

/** Lucía's running block: last week and this one. Next week is the coach's to prepare. */
const tourProgram: Program = {
  id: 'tour-program',
  name: 'Fuerza · base',
  weeks: 2,
  status: 'READY',
  notes: 'Prioriza la técnica y apunta el esfuerzo de cada serie.',
  days: [...strengthWeek(1, 0), ...strengthWeek(2, 2.5)],
};

export const tourAssignment: ProgramAssignment = {
  id: 'tour-assignment',
  programId: tourProgram.id!,
  sourceProgramId: tourProgram.id,
  programName: tourProgram.name,
  weeks: 2,
  startDate: tourLastWeek,
  status: 'ACTIVE',
  createdAt: `${tourLastWeek}T10:00:00Z`,
  endedAt: null,
};

const librarySession: Program = {
  id: 'tour-session-torso',
  name: 'Torso con mancuernas',
  weeks: 1,
  status: 'READY',
  notes: 'Para casa o un gimnasio pequeño.',
  days: [
    {
      week: 1,
      dayIndex: 1,
      name: 'Torso con mancuernas',
      notes: null,
      exercises: [
        exercise(
          'base-pecho-press-de-pecho-plano-mancuernas',
          'Press de Banca con Mancuernas',
          3,
          [8, 12],
          8,
          16,
          120,
        ),
        exercise(
          'base-dorsales-remo-con-mancuerna-mancuernas',
          'Remo con Mancuerna',
          3,
          [10, 12],
          8,
          18,
          90,
        ),
        exercise('base-abdominales-plancha-peso-corporal', 'Plancha', 3, [1, 1], null, null, 60),
      ],
    },
  ],
};
const libraryLegs: Program = {
  id: 'tour-session-pierna',
  name: 'Pierna en casa',
  weeks: 1,
  status: 'READY',
  notes: null,
  days: [
    {
      week: 1,
      dayIndex: 1,
      name: 'Pierna en casa',
      notes: null,
      exercises: [
        exercise(
          'base-cuadriceps-sentadilla-copa-goblet-mancuernas',
          'Sentadilla Copa (Goblet) con Mancuernas',
          4,
          [10, 12],
          8,
          14,
          90,
        ),
        exercise(
          'base-cuadriceps-zancadas-mancuernas',
          'Zancadas con Mancuernas',
          3,
          [10, 10],
          8,
          10,
          90,
        ),
      ],
    },
  ],
};
const libraryWeek: Program = {
  id: 'tour-week-base',
  name: 'Semana de fuerza · 3 días',
  weeks: 1,
  status: 'READY',
  notes: 'Semana tipo para quien entrena lunes, miércoles y viernes.',
  days: strengthWeek(1, 0),
};

/** The coach's library: the block Lucía runs, a loose week and two sessions. */
export const tourPrograms: Program[] = [tourProgram, libraryWeek, librarySession, libraryLegs];
export const tourProgramSummary = (program: Program): ProgramSummary => ({
  id: program.id!,
  name: program.name,
  weeks: program.weeks,
  dayCount: program.days.length,
  updatedAt: `${tourLastWeek}T10:00:00Z`,
  status: program.status,
});
export const tourLibrary: LibraryItem[] = [
  {
    id: 'tour-program',
    type: 'PROGRAM',
    category: 'PROGRAM',
    favorite: true,
    tags: ['Fuerza', 'Powerlifting'],
    equipment: 'Barra',
    minutes: 70,
    lastUsed: tourLastWeek,
  },
  {
    id: 'tour-week-base',
    type: 'PROGRAM',
    category: 'WEEK',
    favorite: false,
    tags: ['Fuerza'],
    equipment: 'Barra',
    minutes: 65,
    lastUsed: null,
  },
  {
    id: 'tour-session-torso',
    type: 'PROGRAM',
    category: 'SESSION',
    favorite: true,
    tags: ['Torso'],
    equipment: 'Mancuernas',
    minutes: 45,
    lastUsed: null,
  },
  {
    id: 'tour-session-pierna',
    type: 'PROGRAM',
    category: 'SESSION',
    favorite: false,
    tags: ['Pierna', 'Casa'],
    equipment: 'Mancuernas',
    minutes: 35,
    lastUsed: null,
  },
];

const followup = (day: number) => ({
  schedule: { day, time: '18:00', timeZone: 'Europe/Madrid', paused: false },
  startedAt: `${shiftWeek(tourWeek, -6)}T10:00:00Z`,
  nextDueAt: `${dayOf(tourWeek, day)}T17:00:00Z`,
});

/** Free portraits from randomuser.me (allowed by the CSP), so the roster looks like a real one. */
const portrait = (id: string) => `https://randomuser.me/api/portraits/${id}.jpg`;

export const tourClients: CoachClient[] = [
  {
    linkId: 'tour-lucia',
    client: { name: 'Lucía Vega', email: 'lucia@example.test', picture: portrait('women/65') },
    since: shiftWeek(tourWeek, -6),
    followup: followup(7),
    permissions: {
      training: true,
      editTraining: true,
      nutrition: true,
      editNutrition: true,
      body: true,
    },
    setup: {
      goalFocus: 'PERFORMANCE',
      services: { training: true, nutrition: true, progress: true },
      goal: 'Competir en powerlifting en primavera',
      experience: 'Intermedia · 3 años entrenando',
      trainingDays: 3,
      equipment: 'Gimnasio completo',
      reviewed: true,
      stepGoal: 8000,
      kcalGoal: 2200,
      goalWeight: 63,
    },
    notes: {
      pinnedNote: 'Molestia en el hombro derecho: nada de press tras nuca.',
      avoidedExercises: [],
    },
  },
  {
    linkId: 'tour-mateo',
    client: { name: 'Mateo Gil', email: 'mateo@example.test', picture: portrait('men/75') },
    since: shiftWeek(tourWeek, -3),
    followup: followup(5),
    permissions: {
      training: true,
      editTraining: true,
      nutrition: false,
      editNutrition: false,
      body: true,
    },
    setup: {
      goalFocus: 'GENERAL',
      services: { training: true, nutrition: false, progress: true },
      goal: 'Ganar fuerza general',
      experience: 'Principiante',
      trainingDays: 2,
      equipment: 'Mancuernas en casa',
      reviewed: true,
      stepGoal: 7000,
    },
  },
  {
    linkId: 'tour-carla',
    client: { name: 'Carla Soto', email: 'carla@example.test', picture: portrait('women/44') },
    since: shiftWeek(tourWeek, -9),
    followup: followup(1),
    permissions: {
      training: true,
      editTraining: true,
      nutrition: true,
      editNutrition: true,
      body: true,
    },
    setup: {
      goalFocus: 'WEIGHT_CHANGE',
      services: { training: true, nutrition: true, progress: true },
      goal: 'Perder 6 kg sin perder fuerza',
      experience: 'Principiante',
      trainingDays: 3,
      equipment: 'Gimnasio completo',
      reviewed: true,
      stepGoal: 10000,
      kcalGoal: 1800,
      goalWeight: 68,
    },
  },
];

export const tourStatuses: ClientStatus[] = [
  {
    linkId: 'tour-lucia',
    level: 'AMBER',
    lastActivity: today,
    lastWorkout: dayOf(tourLastWeek, 5),
    lastCheckin: tourWeek,
    nextWeekStatus: 'MISSING',
    pendingReplies: 1,
    weightChange: -0.4,
    signals: [],
  },
  {
    linkId: 'tour-mateo',
    level: 'GREEN',
    lastActivity: today,
    lastWorkout: dayOf(tourLastWeek, 4),
    lastCheckin: tourLastWeek,
    nextWeekStatus: 'SCHEDULED',
    pendingReplies: 0,
    weightChange: 0.2,
    signals: [],
  },
  {
    linkId: 'tour-carla',
    level: 'RED',
    lastActivity: carlaLastLog,
    lastWorkout: carlaLastLog,
    lastCheckin: shiftWeek(tourWeek, -2),
    nextWeekStatus: 'DRAFT',
    pendingReplies: 0,
    weightChange: 0.1,
    signals: [
      { reason: 'INACTIVE', level: 'RED', value: carlaIdleDays() },
      { reason: 'CHECKIN_MISSING', level: 'AMBER', value: 1 },
      { reason: 'WEIGHT_STALLED', level: 'AMBER', value: 3 },
    ],
  },
];

export const tourInvitations: PendingInvitation[] = [];

export const tourCheckins: Checkin[] = [
  {
    id: 'tour-checkin',
    linkId: 'tour-lucia',
    weekStart: tourWeek,
    weightAvg: 63.4,
    energy: 2,
    sleep: 3,
    trainingAdherence: 4,
    dietAdherence: 4,
    answers: [
      {
        question: '¿Qué ha ido bien?',
        answer: 'El press de banca: las cuatro series han salido limpias.',
      },
      {
        question: '¿Qué sesión te ha costado más?',
        answer: 'La de sentadilla. La última serie se me hizo muy pesada y he dormido poco.',
      },
    ],
    notes: 'He completado las sesiones, pero me noto más cansada que otras semanas.',
    coachReply: null,
    repliedAt: null,
    createdAt: `${tourWeek}T18:00:00Z`,
    updatedAt: `${tourWeek}T18:00:00Z`,
    updates: [],
    submissionStatus: 'FINAL',
  },
  {
    id: 'tour-checkin-previous',
    linkId: 'tour-lucia',
    weekStart: tourLastWeek,
    weightAvg: 63.8,
    energy: 4,
    sleep: 4,
    trainingAdherence: 5,
    dietAdherence: 4,
    answers: [
      { question: '¿Qué ha ido bien?', answer: 'Todo en su sitio, me he visto fuerte.' },
      { question: '¿Qué sesión te ha costado más?', answer: 'Ninguna en especial.' },
    ],
    notes: 'Buena semana.',
    coachReply: 'Muy bien, Lucía. Subimos 2,5 kg en sentadilla y peso muerto.',
    repliedAt: `${tourLastWeek}T20:00:00Z`,
    createdAt: `${tourLastWeek}T18:00:00Z`,
    updatedAt: `${tourLastWeek}T18:00:00Z`,
    updates: [],
    submissionStatus: 'FINAL',
  },
];

export const tourSettings: ProfessionalSettings = {
  displayName: 'Laura Díaz · Entrenadora',
  presentation: 'Entrenamiento de fuerza adaptado a cada persona.',
  showAccountPhoto: false,
  services: { training: true, nutrition: true, progress: true },
  prefill: true,
  review: { day: 7, time: '18:00', timeZone: 'Europe/Madrid', paused: false },
  version: 1,
  effortMethod: 'RPE',
  dumbbellLoad: 'EACH',
  specialty: 'GENERAL',
  clientTerm: 'ATLETA',
};

/** A day counts as trained once it is behind us: the tour reads the same on any weekday. */
const trained = (week: string, dayIndex: number) => dayOf(week, dayIndex) < today;
// With no load set by the coach, the athlete still writes down what she moved.
const kilos = (item: ProgramExercise) => String(item.prescription?.load?.amount ?? 35);

function workoutOf(week: string, day: ProgramDay): CompletedWorkout {
  const finished = parseISO(`${dayOf(week, day.dayIndex)}T19:10:00`).getTime();
  return {
    id: `tour-workout-${week}-${day.dayIndex}`,
    name: day.name,
    startedAt: finished - 62 * 60000,
    finishedAt: finished,
    notes: day.dayIndex === 1 ? 'Última serie muy justa.' : '',
    programDayId: `tour-day-${week}-${day.dayIndex}`,
    programOrigin: 'PRESCRIBED',
    exercises: day.exercises.map((item, index) => ({
      id: `tour-ex-${week}-${day.dayIndex}-${index}`,
      exerciseId: item.exerciseId,
      notes: '',
      sets: Array.from({ length: item.sets }, (_, set) => ({
        id: `tour-set-${week}-${day.dayIndex}-${index}-${set}`,
        type: 'normal' as const,
        weight: kilos(item),
        reps: String(item.repsMin ?? ''),
        rpe: item.targetRpe ? String(Math.min(10, item.targetRpe + (set === 2 ? 1 : 0))) : '',
        completed: true,
      })),
    })),
  };
}

const programWeeks = [tourLastWeek, tourWeek];
export const tourWorkouts: CompletedWorkout[] = programWeeks
  .flatMap((week, index) =>
    tourProgram.days
      .filter((day) => day.week === index + 1 && trained(week, day.dayIndex))
      .map((day) => workoutOf(week, day)),
  )
  .sort((a, b) => b.finishedAt - a.finishedAt);

export const tourSessions: ProgramSession[] = programWeeks.flatMap((week, index) =>
  tourProgram.days
    .filter((day) => day.week === index + 1)
    .map((day) => {
      const workout = tourWorkouts.find(
        (item) => item.programDayId === `tour-day-${week}-${day.dayIndex}`,
      );
      const sets = day.exercises.reduce((sum, item) => sum + item.sets, 0);
      return {
        dayId: `tour-day-${week}-${day.dayIndex}`,
        week: day.week,
        dayIndex: day.dayIndex,
        date: dayOf(week, day.dayIndex),
        name: day.name,
        notes: day.notes,
        exercises: day.exercises,
        workoutId: workout?.id ?? null,
        workoutName: workout?.name ?? null,
        finishedAt: workout?.finishedAt ?? null,
        origin: workout ? ('PRESCRIBED' as const) : null,
        comment: null,
        completedSets: workout ? sets : null,
        recordedSets: workout ? sets : null,
      };
    }),
);

/** Six weeks of one daily figure, ending this week; days still to come, or after `until`, stay empty. */
function weekly(
  base: number,
  step: number,
  wobble: number,
  digits: number,
  until = today,
): WeekSummary[] {
  const round = (value: number) => Number(value.toFixed(digits));
  let previous: number | null = null;
  return Array.from({ length: 6 }, (_, index) => {
    const weekStart = shiftWeek(tourWeek, index - 5);
    const days = Array.from({ length: 7 }, (_, day) =>
      dayOf(weekStart, day + 1) > until
        ? null
        : round(base + step * index + wobble * Math.sin(index * 7 + day * 2.3)),
    );
    const logged = days.filter((value): value is number => value !== null);
    const average = logged.length
      ? round(logged.reduce((sum, value) => sum + value, 0) / logged.length)
      : null;
    const summary = {
      weekStart,
      days,
      average,
      delta: average !== null && previous !== null ? round(average - previous) : null,
      entries: logged.length,
    };
    previous = average ?? previous;
    return summary;
  }).reverse();
}
export const tourWeights = weekly(65.2, -0.36, 0.3, 1);
export const tourSteps = weekly(6900, 100, 1400, 0);
export const tourCalories = weekly(2150, 10, 160, 0);


/** Each athlete's own weight and steps, so no two files show the same numbers. */
export const tourSeries: Record<string, { weights: WeekSummary[]; steps: WeekSummary[] }> = {
  'tour-lucia': { weights: tourWeights, steps: tourSteps },
  'tour-mateo': { weights: weekly(77.2, 0.15, 0.3, 1), steps: weekly(6900, 90, 1100, 0) },
  'tour-carla': {
    weights: weekly(75.6, -0.2, 0.3, 1, carlaLastLog),
    steps: weekly(6400, -150, 1500, 0, carlaLastLog),
  },
};

export const emptyWeek = (linkId: string, weekStart: string): SavedWeek => ({
  linkId,
  weekStart,
  version: 0,
  assignmentId: null,
  publishedVersion: null,
  updatedAt: null,
  content: {
    program: {
      id: null,
      name: `Semana del ${weekStart}`,
      notes: null,
      weeks: 1,
      days: [],
      status: 'DRAFT',
    },
    privateNotes: '',
    intent: 'BUILD',
    decision: '',
  },
});
