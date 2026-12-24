export type MuscleGroup =
  | 'pecho'
  | 'espalda_alta'
  | 'dorsales'
  | 'lumbares'
  | 'trapecios'
  | 'cuadriceps'
  | 'femorales'
  | 'gluteos'
  | 'gemelos'
  | 'abductores'
  | 'aductores'
  | 'hombros'
  | 'biceps'
  | 'triceps'
  | 'antebrazos'
  | 'abdominales'
  | 'cardio';

export const MUSCLE_LABEL: Record<MuscleGroup, string> = {
  pecho: 'Pecho',
  espalda_alta: 'Espalda alta',
  dorsales: 'Dorsales',
  lumbares: 'Lumbares',
  trapecios: 'Trapecios',
  cuadriceps: 'Cuádriceps',
  femorales: 'Femorales',
  gluteos: 'Glúteos',
  gemelos: 'Gemelos',
  abductores: 'Abductores',
  aductores: 'Aductores',
  hombros: 'Hombros',
  biceps: 'Bíceps',
  triceps: 'Tríceps',
  antebrazos: 'Antebrazos',
  abdominales: 'Abdominales',
  cardio: 'Cardio',
};

export type Equipment =
  | 'barra'
  | 'mancuernas'
  | 'maquina'
  | 'peso corporal'
  | 'polea'
  | 'banda'
  | 'multipower'
  | 'kettlebell';

export type SetType = 'normal' | 'warmup' | 'drop' | 'failure';

export type Tab = 'home' | 'train' | 'templates' | 'history' | 'exercises';

export interface Exercise {
  id: string;
  name: string;
  muscle: MuscleGroup;
  equipment: Equipment;
  custom?: boolean;
  gifUrl?: string;
  synergists?: Partial<Record<MuscleGroup, number>>;
  tags?: string[];
  /** Original English name, kept so imports and English searches still match. */
  nameEn?: string;
  /** Other names people search for: gym slang, English, typos ("face pull", "banca"). */
  searchTerms?: string[];
  /** Rare catalogue entry: left out of lists, only found by searching for it. */
  hidden?: boolean;
  /** Same exercise and animation as this basic one; never offered, kept for history. */
  duplicateOf?: string;
  /** How usual it is for its muscle: 1 is the first one people look for. */
  rank?: number;
  options?: {
    grips?: string[];
  };
}

export interface WorkoutSet {
  id: string;
  type: SetType;
  weight: string;
  reps: string;
  distance?: string;
  duration?: string;
  rpe?: string;
  rir?: string;
  skipReason?: string;
  completed: boolean;
}

export interface WorkoutExercise {
  videoUrl?: string | null;
  videoSet?: number | null;
  videoSeconds?: number | null;
  id: string;
  exerciseId: string;
  variant?: {
    grip?: string;
    machine?: string;
  };
  notes: string;
  supersetId?: string;
  sets: WorkoutSet[];
}

/** How a workout relates to a coach's program: done as written, or changed by the client. */
export type ProgramOrigin = 'PRESCRIBED' | 'PRESCRIBED_MODIFIED';

/** What a prescribed day asked for, to tell on finishing whether the client changed it. */
export interface ProgramPlanItem {
  exerciseId: string;
  sets: number;
}

export interface ActiveWorkout {
  /** Made when the session starts and sent with it: the server keeps one workout per id. */
  clientSessionId?: string;
  /** The version of the saved workout being edited, to notice a change made on another device. */
  editingVersion?: number;
  name: string;
  startedAt: number;
  notes?: string;
  exercises: WorkoutExercise[];
  editingId?: string;
  editingFinishedAt?: number;
  programDayId?: string;
  programOrigin?: ProgramOrigin;
  programPlan?: ProgramPlanItem[];
  coachSetTargets?: Record<string, string>;
  coachExerciseNotes?: Record<string, string>;
  /** Which exercise each row was planned with: changed for another, its kilos and its note are not of that one. */
  coachExerciseIds?: Record<string, string>;
  /** The coach's protocol line per exercise, as the coach wrote it. */
  coachExerciseProtocols?: Record<string, string>;
  /** What the coach called each exercise, for one that is no longer in the catalogue. */
  coachExerciseNames?: Record<string, string>;
  /** What was being edited, as it was opened: leaving without changes asks nothing. */
  editingFrom?: string;
  /** What each prescribed set was preloaded with; `varies` when the sets of its exercise differ. */
  coachSetPlan?: Record<
    string,
    {
      weight: string;
      reps: string;
      repsMax?: number | null;
      varies: boolean;
      effort?: { kind: string; value: number } | null;
      top?: boolean;
      fromTop?: { percent: number; increment: number } | null;
    }
  >;
  /** Seconds of rest the coach prescribed, per exercise row. */
  coachRest?: Record<string, number>;
}

export interface CompletedWorkout {
  id: string;
  clientSessionId?: string | null;
  version?: number | null;
  name: string;
  startedAt: number;
  finishedAt: number;
  notes?: string;
  exercises: WorkoutExercise[];
  programDayId?: string | null;
  programOrigin?: ProgramOrigin | null;
}

/** A finished workout the server has not confirmed yet. It lives on this device until it does. */
export interface PendingWorkout {
  record: CompletedWorkout & { clientSessionId: string };
  /** Why the server refused it; absent while it only waits for the network. */
  refused?: string;
}

/**
 * A set, exercise and workout as `/workouts/recent` sends them (RecentWorkoutDTO in the server): what
 * calendars, charts, previous-set hints and records read. No notes, videos or set ids; the exercise id,
 * the workout notes, RPE and RIR only come in the coach's version. The full workout is in the history.
 */
export type RecentSet = Pick<
  WorkoutSet,
  'type' | 'weight' | 'reps' | 'completed' | 'rpe' | 'rir' | 'distance' | 'duration'
>;

export interface RecentExercise {
  id?: string;
  exerciseId: string;
  variant?: WorkoutExercise['variant'];
  supersetId?: string | null;
  sets: RecentSet[];
}

export interface RecentWorkout {
  id: string;
  name: string;
  startedAt: number;
  finishedAt: number;
  notes?: string;
  exercises: RecentExercise[];
}

export interface Template {
  id: string;
  name: string;
  exercises: {
    exerciseId: string;
    variant?: { grip?: string; machine?: string };
    /** How many sets; missing in templates saved before it was kept. */
    sets?: number | null;
    /** Exercises with the same number are done in turns. */
    supersetGroup?: number | null;
  }[];
}

/** What an exercise opens with when nobody said how many: a run is one go, not three sets. */
export const defaultSets = (exerciseId: string) => (exerciseId.startsWith('base-cardio-') ? 1 : 3);

export const SET_TYPE_LABEL: Record<SetType, string> = {
  normal: '',
  warmup: 'C',
  drop: 'D',
  failure: 'F',
};
