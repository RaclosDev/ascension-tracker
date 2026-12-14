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
const carlaLastLog = dayOf(tourLastWeek, 2);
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

const tourAssignment: ProgramAssignment = {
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
  {
    linkId: 'tour-hugo',
    client: { name: 'Hugo Ramos', email: 'hugo@example.test', picture: portrait('men/32') },
    since: shiftWeek(tourWeek, -14),
    followup: followup(7),
    permissions: {
      training: true,
      editTraining: true,
      nutrition: false,
      editNutrition: false,
      body: true,
    },
    setup: {
      goalFocus: 'PERFORMANCE',
      services: { training: true, nutrition: false, progress: true },
      goal: 'Total de 600 kg en el regional de mayo',
      experience: 'Avanzado · 6 años compitiendo',
      trainingDays: 4,
      equipment: 'Gimnasio completo',
      reviewed: true,
      stepGoal: 8000,
    },
    notes: {
      pinnedNote: 'Compite en −93 kg: vigilar el peso las tres semanas antes.',
      avoidedExercises: [],
    },
  },
  {
    linkId: 'tour-nuria',
    client: { name: 'Nuria Prado', email: 'nuria@example.test', picture: portrait('women/68') },
    since: shiftWeek(tourWeek, -5),
    followup: followup(7),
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
      goal: 'Bajar a 66 kg antes del verano',
      experience: 'Principiante · 1 año',
      trainingDays: 3,
      equipment: 'Gimnasio completo',
      reviewed: true,
      stepGoal: 9000,
      kcalGoal: 1700,
      goalWeight: 66,
    },
  },
  {
    linkId: 'tour-pablo',
    client: { name: 'Pablo Nieto', email: 'pablo@example.test', picture: portrait('men/41') },
    since: shiftWeek(tourWeek, -11),
    followup: followup(6),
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
      goal: 'Ponerse en forma y quitarse el dolor de espalda',
      experience: 'Intermedio · 2 años',
      trainingDays: 3,
      equipment: 'Gimnasio completo',
      reviewed: true,
      stepGoal: 8000,
    },
  },
  {
    linkId: 'tour-elena',
    client: { name: 'Elena Costa', email: 'elena@example.test', picture: portrait('women/22') },
    since: shiftWeek(tourWeek, -8),
    followup: followup(7),
    permissions: {
      training: true,
      editTraining: true,
      nutrition: true,
      editNutrition: true,
      body: true,
    },
    setup: {
      goalFocus: 'MAINTAIN',
      services: { training: true, nutrition: true, progress: true },
      goal: 'Ganar músculo manteniendo el peso',
      experience: 'Intermedia · 4 años',
      trainingDays: 4,
      equipment: 'Gimnasio completo',
      reviewed: true,
      stepGoal: 9000,
      kcalGoal: 2100,
      goalWeight: 60,
    },
  },
  {
    linkId: 'tour-sergio',
    client: { name: 'Sergio Luna', email: 'sergio@example.test', picture: portrait('men/52') },
    since: shiftWeek(tourWeek, -2),
    followup: followup(7),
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
      goal: 'Volver a entrenar después de una lesión de rodilla',
      experience: 'Retoma tras dos años parado',
      trainingDays: 3,
      equipment: 'Gimnasio completo',
      reviewed: true,
      stepGoal: 7000,
    },
    notes: {
      pinnedNote: 'Rodilla izquierda operada: nada de saltos ni sentadilla profunda todavía.',
      avoidedExercises: [],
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
  {
    linkId: 'tour-hugo',
    level: 'GREEN',
    lastActivity: today,
    lastWorkout: dayOf(tourLastWeek, 6),
    lastCheckin: tourWeek,
    nextWeekStatus: 'SCHEDULED',
    pendingReplies: 0,
    weightChange: 0.3,
    signals: [],
  },
  {
    linkId: 'tour-nuria',
    level: 'AMBER',
    lastActivity: today,
    lastWorkout: dayOf(tourLastWeek, 5),
    lastCheckin: tourWeek,
    nextWeekStatus: 'DRAFT',
    pendingReplies: 1,
    weightChange: -1.2,
    signals: [{ reason: 'FEW_FOOD_LOGS', level: 'AMBER', value: 4 }],
  },
  {
    linkId: 'tour-pablo',
    level: 'GREEN',
    lastActivity: today,
    lastWorkout: dayOf(tourLastWeek, 5),
    lastCheckin: tourLastWeek,
    nextWeekStatus: 'SCHEDULED',
    pendingReplies: 0,
    weightChange: -0.3,
    signals: [],
  },
  {
    linkId: 'tour-elena',
    level: 'AMBER',
    lastActivity: today,
    lastWorkout: dayOf(tourLastWeek, 6),
    lastCheckin: tourLastWeek,
    nextWeekStatus: 'MISSING',
    pendingReplies: 0,
    weightChange: 0,
    signals: [{ reason: 'WEIGHT_STALLED', level: 'AMBER', value: 3 }],
  },
  {
    linkId: 'tour-sergio',
    level: 'AMBER',
    lastActivity: today,
    lastWorkout: dayOf(tourLastWeek, 1),
    lastCheckin: null,
    nextWeekStatus: 'DRAFT',
    pendingReplies: 0,
    weightChange: -0.3,
    signals: [{ reason: 'CHECKIN_MISSING', level: 'AMBER', value: 1 }],
  },
];

export const tourInvitations: PendingInvitation[] = [];

/** One weekly check-in: scores are energy, sleep, training and diet, from 1 to 5. */
function checkin(
  linkId: string,
  weekStart: string,
  weightAvg: number,
  [energy, sleep, trainingAdherence, dietAdherence]: [number, number, number, number],
  text: { good: string; hard: string; notes: string; reply?: string },
): Checkin {
  return {
    id: `tour-checkin-${linkId}-${weekStart}`,
    linkId,
    weekStart,
    weightAvg,
    energy,
    sleep,
    trainingAdherence,
    dietAdherence,
    answers: [
      { question: '¿Qué ha ido bien?', answer: text.good },
      { question: '¿Qué sesión te ha costado más?', answer: text.hard },
    ],
    notes: text.notes,
    coachReply: text.reply ?? null,
    repliedAt: text.reply ? `${weekStart}T20:00:00Z` : null,
    createdAt: `${weekStart}T18:00:00Z`,
    updatedAt: `${weekStart}T18:00:00Z`,
    updates: [],
    submissionStatus: 'FINAL',
  };
}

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
  ...[
    checkin('tour-hugo', tourWeek, 92.4, [4, 4, 5, 4], {
      good: 'La sentadilla a 192,5 kg se movió rápida, mejor que hace un mes.',
      hard: 'El peso muerto del sábado: la espalda llegó cargada.',
      notes: 'Semana sólida. El codo ya no molesta en la banca.',
      reply: 'Perfecto, Hugo. La que viene es de descarga antes de la última subida.',
    }),
    checkin('tour-hugo', tourLastWeek, 92.1, [4, 3, 5, 4], {
      good: 'Todas las series a su RPE.',
      hard: 'El press de banca con pausa.',
      notes: 'He dormido peor por trabajo.',
      reply: 'Bien llevado. Mantén la pausa aunque baje un poco el peso.',
    }),
    checkin('tour-nuria', tourWeek, 69.1, [3, 3, 4, 2], {
      good: 'He ido a entrenar los tres días.',
      hard: 'El fin de semana: dos comidas fuera y no las apunté.',
      notes: 'Entre semana bien, pero el sábado y el domingo se me van.',
    }),
    checkin('tour-nuria', tourLastWeek, 69.5, [4, 4, 4, 4], {
      good: 'He bajado medio kilo sin pasar hambre.',
      hard: 'Ninguna.',
      notes: 'Contenta con la semana.',
      reply: 'Muy bien, Nuria. Seguimos igual; prueba a dejar preparada la comida del sábado.',
    }),
    checkin('tour-pablo', tourLastWeek, 81.3, [4, 5, 5, 4], {
      good: 'Ya no me duele la espalda al levantarme.',
      hard: 'El remo con barra, me cuesta mantener la espalda recta.',
      notes: 'Muy buena semana.',
      reply: 'Genial, Pablo. Cambiamos el remo con barra por remo en polea esta semana.',
    }),
    checkin('tour-elena', tourLastWeek, 60.2, [3, 4, 4, 4], {
      good: 'Hip thrust: he subido 5 kg.',
      hard: 'Las dominadas, sigo sin hacer más de tres.',
      notes: 'El peso no se mueve, pero me veo mejor en el espejo.',
      reply: 'Es lo que buscamos: mismo peso y más músculo. Seguimos.',
    }),
    checkin('tour-mateo', tourLastWeek, 77.6, [4, 4, 4, 5], {
      good: 'He podido entrenar en casa los dos días.',
      hard: 'Las zancadas, me cuesta el equilibrio.',
      notes: 'Todo bien.',
      reply: 'Muy bien, Mateo. Haz las zancadas apoyado en la pared al principio.',
    }),
  ],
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

/**
 * A day counts as trained once it has started: the tour reads the same on any weekday, Mondays
 * included (with "< today" the current week was empty on Mondays and there was no session to open).
 */
const trained = (week: string, dayIndex: number) => dayOf(week, dayIndex) <= today;
// With no load set by the coach, the athlete still writes down what she moved.
const kilos = (item: ProgramExercise) => String(item.prescription?.load?.amount ?? 35);

/** Lucía keeps the ids the guided tour points at; the other athletes carry their own key. */
const keyOf = (linkId: string) => (linkId === 'tour-lucia' ? '' : `${linkId.slice(5)}-`);

function workoutOf(week: string, day: ProgramDay, linkId = 'tour-lucia'): CompletedWorkout {
  const date = dayOf(week, day.dayIndex);
  const dayStart = parseISO(`${date}T00:00:00`).getTime();
  // Today's session is already over, never in the future, and stays inside its own day.
  const finished = Math.min(
    parseISO(`${date}T19:10:00`).getTime(),
    Math.max(dayStart + 60000, Date.now() - 5 * 60000),
  );
  const key = keyOf(linkId);
  return {
    id: `tour-workout-${key}${week}-${day.dayIndex}`,
    name: day.name,
    startedAt: Math.max(dayStart, finished - 62 * 60000),
    finishedAt: finished,
    notes: day.dayIndex === 1 ? 'Última serie muy justa.' : '',
    programDayId: `tour-day-${key}${week}-${day.dayIndex}`,
    programOrigin: 'PRESCRIBED',
    exercises: day.exercises.map((item, index) => ({
      id: `tour-ex-${key}${week}-${day.dayIndex}-${index}`,
      exerciseId: item.exerciseId,
      notes: '',
      sets: Array.from({ length: item.sets }, (_, set) => ({
        id: `tour-set-${key}${week}-${day.dayIndex}-${index}-${set}`,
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

/** What an athlete trained from their block, and the sessions the coach sees next to it. */
function trainingOf(
  linkId: string,
  program: Program,
  skipped: (week: string, dayIndex: number) => boolean = () => false,
) {
  const key = keyOf(linkId);
  const workouts = programWeeks
    .flatMap((week, index) =>
      program.days
        .filter(
          (day) =>
            day.week === index + 1 && trained(week, day.dayIndex) && !skipped(week, day.dayIndex),
        )
        .map((day) => workoutOf(week, day, linkId)),
    )
    .sort((a, b) => b.finishedAt - a.finishedAt);
  const sessions: ProgramSession[] = programWeeks.flatMap((week, index) =>
    program.days
      .filter((day) => day.week === index + 1)
      .map((day) => {
        const dayId = `tour-day-${key}${week}-${day.dayIndex}`;
        const workout = workouts.find((item) => item.programDayId === dayId);
        const sets = day.exercises.reduce((sum, item) => sum + item.sets, 0);
        return {
          dayId,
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
  return { workouts, sessions };
}

const lucia = trainingOf('tour-lucia', tourProgram);

/** Loads scaled to each athlete, rounded to the 2,5 kg a gym can load. */
function scaled(days: ProgramDay[], factor: number): ProgramDay[] {
  return days.map((day) => ({
    ...day,
    exercises: day.exercises.map((item) => {
      const amount = item.prescription?.load?.amount;
      if (amount == null || !item.prescription?.load) return item;
      return {
        ...item,
        prescription: {
          ...item.prescription,
          load: { ...item.prescription.load, amount: Math.round((amount * factor) / 2.5) * 2.5 },
        },
      };
    }),
  }));
}
const onDays = (days: ProgramDay[], indexes: number[]): ProgramDay[] =>
  days.map((day, i) => ({ ...day, dayIndex: indexes[i % indexes.length] }));

function block(id: string, name: string, notes: string, days: ProgramDay[]): Program {
  return { id, name, weeks: 2, status: 'READY', notes, days };
}
const assignmentOf = (
  linkId: string,
  program: Program,
  since = tourLastWeek,
): ProgramAssignment => ({
  id: `tour-assignment-${linkId.slice(5)}`,
  programId: program.id!,
  sourceProgramId: null,
  programName: program.name,
  weeks: program.weeks,
  startDate: since,
  status: 'ACTIVE',
  createdAt: `${since}T10:00:00Z`,
  endedAt: null,
});

const homeWeek = (week: number): ProgramDay[] =>
  onDays(
    [...librarySession.days, ...libraryLegs.days].map((day) => ({ ...day, week })),
    [2, 4],
  );
const upperLower = (week: number, add: number): ProgramDay[] => [
  ...strengthWeek(week, add),
  {
    week,
    dayIndex: 6,
    name: 'Torso y brazos',
    notes: null,
    exercises: librarySession.days[0].exercises,
  },
];

/** Every other athlete's own block, scaled to what each one lifts. */
const athletePrograms: Record<string, Program> = {
  'tour-mateo': block('tour-block-mateo', 'Fuerza en casa', 'Dos días con mancuernas.', [
    ...homeWeek(1),
    ...homeWeek(2),
  ]),
  'tour-carla': block(
    'tour-block-carla',
    'Fuerza y déficit',
    'Mantener la fuerza mientras baja el peso.',
    scaled([...strengthWeek(1, 0), ...strengthWeek(2, 0)], 0.8),
  ),
  'tour-hugo': block(
    'tour-block-hugo',
    'Powerlifting · intensificación',
    'Bloque de cuatro días hacia el regional.',
    scaled([...upperLower(1, 0), ...upperLower(2, 2.5)], 2.1),
  ),
  'tour-nuria': block(
    'tour-block-nuria',
    'Fuerza básica · 3 días',
    'Cuerpo completo, sin prisa con las cargas.',
    scaled([...strengthWeek(1, 0), ...strengthWeek(2, 2.5)], 0.7),
  ),
  'tour-pablo': block(
    'tour-block-pablo',
    'Espalda sana',
    'Prioriza la técnica; si duele, baja el peso.',
    scaled([...strengthWeek(1, 0), ...strengthWeek(2, 2.5)], 1.1),
  ),
  'tour-elena': block(
    'tour-block-elena',
    'Hipertrofia · 4 días',
    'Rangos de 8 a 12, cerca del fallo en la última serie.',
    scaled([...upperLower(1, 0), ...upperLower(2, 2.5)], 0.75),
  ),
  'tour-sergio': block(
    'tour-block-sergio',
    'Vuelta al gimnasio',
    'Cargas suaves; la rodilla manda.',
    scaled([...strengthWeek(1, 0), ...strengthWeek(2, 0)], 0.6),
  ),
};

/** Carla stopped after last Tuesday; Sergio has only made one session so far. */
const skips: Record<string, (week: string, dayIndex: number) => boolean> = {
  'tour-carla': (week, dayIndex) => dayOf(week, dayIndex) > carlaLastLog,
  'tour-sergio': (week, dayIndex) => !(week === tourLastWeek && dayIndex === 1),
};

export const tourAthletePrograms: Program[] = Object.values(athletePrograms);
export const tourAssignments: Record<string, ProgramAssignment[]> = {
  'tour-lucia': [tourAssignment],
  ...Object.fromEntries(
    Object.entries(athletePrograms).map(([linkId, program]) => [
      linkId,
      [assignmentOf(linkId, program)],
    ]),
  ),
};
export const tourTraining: Record<
  string,
  { workouts: CompletedWorkout[]; sessions: ProgramSession[] }
> = {
  'tour-lucia': lucia,
  ...Object.fromEntries(
    Object.entries(athletePrograms).map(([linkId, program]) => [
      linkId,
      trainingOf(linkId, program, skips[linkId]),
    ]),
  ),
};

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
const tourWeights = weekly(65.2, -0.36, 0.3, 1);
const tourSteps = weekly(6900, 100, 1400, 0);
const tourCalories = weekly(2150, 10, 160, 0);

/** Each athlete's own weight and steps, so no two files show the same numbers. */
export const tourSeries: Record<string, { weights: WeekSummary[]; steps: WeekSummary[] }> = {
  'tour-lucia': { weights: tourWeights, steps: tourSteps },
  'tour-mateo': { weights: weekly(77.2, 0.15, 0.3, 1), steps: weekly(6900, 90, 1100, 0) },
  'tour-carla': {
    weights: weekly(75.6, -0.2, 0.3, 1, carlaLastLog),
    steps: weekly(6400, -150, 1500, 0, carlaLastLog),
  },
  'tour-hugo': { weights: weekly(91.6, 0.15, 0.4, 1), steps: weekly(8400, 50, 1200, 0) },
  'tour-nuria': { weights: weekly(70.9, -0.4, 0.3, 1), steps: weekly(9600, 60, 1700, 0) },
  'tour-pablo': { weights: weekly(82.1, -0.15, 0.3, 1), steps: weekly(8800, 40, 1300, 0) },
  'tour-elena': { weights: weekly(60.2, 0, 0.25, 1), steps: weekly(8100, -40, 1400, 0) },
  'tour-sergio': { weights: weekly(88.4, -0.1, 0.3, 1), steps: weekly(6200, 150, 1500, 0) },
};

/** Calories for the athletes who share what they eat. */
export const tourKcal: Record<string, WeekSummary[]> = {
  'tour-lucia': tourCalories,
  'tour-nuria': weekly(1820, -10, 260, 0),
  'tour-elena': weekly(2080, 0, 140, 0),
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
