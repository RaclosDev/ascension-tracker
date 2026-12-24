import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../../api/client';
import { isAxiosError } from 'axios';
import { WEEKDAY_LABELS } from './weekdays';
import { competitionLiftOf } from '../powerlifting';
import { doseUnit } from '../workout/hold';

/** Mirrors the backend ProgramDtos: the builder always saves the whole program at once. */
export interface ProgramExercise {
  prescription?: ExercisePrescription | null;
  exerciseId: string;
  exerciseName: string | null;
  variantGrip?: string | null;
  variantMachine?: string | null;
  sets: number;
  repsMin: number | null;
  repsMax: number | null;
  targetRpe: number | null;
  targetRir: number | null;
  restSeconds: number | null;
  loadHint: string | null;
  supersetGroup: number | null;
  notes: string | null;
}

export interface PrescribedLoad {
  /** PERCENT_TOP: a share of the top set the athlete lifts that day, for back-offs. */
  mode: 'KG' | 'PERCENT_TM' | 'PERCENT_TOP';
  amount: number;
  unit: 'TOTAL' | 'EACH';
  lift?: 'squat' | 'bench' | 'deadlift' | null;
  increment?: number | null;
  referenceKg?: number | null;
  resolvedKg?: number | null;
  referenceDate?: string | null;
}
export interface SetTarget {
  kind: 'WORK' | 'WARMUP' | 'TOP' | 'BACKOFF';
  reps: number | null;
  rpe: number | null;
  rir: number | null;
  load: PrescribedLoad | null;
  notes?: string | null;
  /** Top of the rep range when the target is "12-15"; `reps` is the bottom. */
  repsMax?: number | null;
}
interface ExercisePrescription {
  load?: PrescribedLoad | null;
  sets?: SetTarget[] | null;
}

export interface ProgramDay {
  week: number;
  dayIndex: number;
  name: string;
  notes: string | null;
  exercises: ProgramExercise[];
}

export interface Program {
  id: string | null;
  name: string;
  notes: string | null;
  weeks: number;
  days: ProgramDay[];
  updatedAt?: string | null;
  status?: 'DRAFT' | 'READY';
}

export interface ProgramSummary {
  id: string;
  name: string;
  weeks: number;
  dayCount: number;
  updatedAt: string;
  status?: 'DRAFT' | 'READY';
}

export const MAX_WEEKS = 52;
/** Training days the server takes in one program. */
const MAX_DAYS = 140;
export const MAX_EXERCISES_PER_DAY = 30;
export { WEEKDAY_LABELS } from './weekdays';

export const emptyProgram = (): Program => ({
  id: null,
  name: '',
  notes: null,
  weeks: 4,
  days: [],
  status: 'DRAFT',
});

/** Half an hour of cardio, a plank of 45 s, 3 × 5 of a competition lift or 3 × 8–12 of the rest. */
function firstDose(exerciseId: string, exerciseName: string) {
  const unit = doseUnit({ exerciseId, exerciseName });
  if (unit === 'min') return { sets: 1, repsMin: 30, repsMax: 30, restSeconds: null };
  if (unit === 's') return { sets: 3, repsMin: 45, repsMax: 45, restSeconds: 60 };
  return competitionLiftOf(exerciseId)
    ? { sets: 3, repsMin: 5, repsMax: 5, restSeconds: 180 }
    : { sets: 3, repsMin: 8, repsMax: 12, restSeconds: 120 };
}

// A competition lift starts as strength work (3 × 5, longer rest); anything else as hypertrophy.
export const newExercise = (exerciseId: string, exerciseName: string): ProgramExercise => ({
  exerciseId,
  exerciseName,
  ...firstDose(exerciseId, exerciseName),
  targetRpe: null,
  targetRir: null,
  loadHint: null,
  supersetGroup: null,
  notes: null,
});

// ---- Pure editor operations: each returns a new program ----

const sortDays = (days: ProgramDay[]) =>
  [...days].sort((a, b) => a.week - b.week || a.dayIndex - b.dayIndex);

export const findDay = (program: Program, week: number, dayIndex: number) =>
  program.days.find((d) => d.week === week && d.dayIndex === dayIndex);

export function addDay(program: Program, week: number, dayIndex: number): Program {
  if (findDay(program, week, dayIndex)) return program;
  const day: ProgramDay = { week, dayIndex, name: `Día ${dayIndex}`, notes: null, exercises: [] };
  return { ...program, days: sortDays([...program.days, day]) };
}

export function removeDay(program: Program, week: number, dayIndex: number): Program {
  return {
    ...program,
    days: program.days.filter((d) => !(d.week === week && d.dayIndex === dayIndex)),
  };
}

export function updateDay(
  program: Program,
  week: number,
  dayIndex: number,
  change: (day: ProgramDay) => ProgramDay,
): Program {
  return {
    ...program,
    days: program.days.map((d) => (d.week === week && d.dayIndex === dayIndex ? change(d) : d)),
  };
}

/** Copies a day into another slot, replacing whatever was there. */
export function copyDay(
  program: Program,
  from: { week: number; dayIndex: number },
  to: { week: number; dayIndex: number },
): Program {
  const source = findDay(program, from.week, from.dayIndex);
  if (!source || (from.week === to.week && from.dayIndex === to.dayIndex)) return program;
  const copy: ProgramDay = {
    ...source,
    week: to.week,
    dayIndex: to.dayIndex,
    exercises: structuredClone(source.exercises),
  };
  const rest = removeDay(program, to.week, to.dayIndex);
  return { ...rest, days: sortDays([...rest.days, copy]) };
}

/** Copies every day of a week onto another week, replacing that week's days. */
const MOST_PERCENT = 200;
/** The same week, with its percentages of the training max `points` higher. Back-offs follow the top set. */
function raised(exercise: ProgramExercise, points: number): ProgramExercise {
  const up = <T extends PrescribedLoad | null | undefined>(load: T): T =>
    load?.mode === 'PERCENT_TM'
      ? { ...load, amount: Math.min(MOST_PERCENT, Math.round((load.amount + points) * 100) / 100) }
      : load;
  const { prescription } = exercise;
  if (!points || !prescription) return exercise;
  return {
    ...exercise,
    prescription: {
      ...prescription,
      load: up(prescription.load),
      sets: prescription.sets?.map((set) => ({ ...set, load: up(set.load) })),
    },
  };
}

/** Whether there is a percentage of the training max to raise in a week. */
export const weekHasPercent = (program: Program, week: number) =>
  program.days.some(
    (day) =>
      day.week === week &&
      day.exercises.some(({ prescription }) =>
        [prescription?.load, ...(prescription?.sets ?? []).map((set) => set.load)].some(
          (load) => load?.mode === 'PERCENT_TM',
        ),
      ),
  );

/** `step`: the points the percentages go up with every week between one and the other. */
export function copyWeek(program: Program, fromWeek: number, toWeek: number, step = 0): Program {
  if (fromWeek === toWeek || toWeek < 1 || toWeek > program.weeks) return program;
  const kept = program.days.filter((d) => d.week !== toWeek);
  const copies = program.days
    .filter((d) => d.week === fromWeek)
    .map((d) => ({
      ...d,
      week: toWeek,
      exercises: structuredClone(d.exercises).map((e) =>
        raised(e, step * Math.max(0, toWeek - fromWeek)),
      ),
    }));
  return { ...program, days: sortDays([...kept, ...copies]) };
}

/** Changes the program length; days beyond the new length are dropped. */
export function setWeeks(program: Program, weeks: number): Program {
  const clamped = Math.min(MAX_WEEKS, Math.max(1, Math.round(weeks) || 1));
  return { ...program, weeks: clamped, days: program.days.filter((d) => d.week <= clamped) };
}

export function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return items;
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/** Why there are too many training days, or null; with what would fit at `perWeek` of them. */
export const tooManyDays = ({ days }: Program, perWeek?: number) =>
  days.length > MAX_DAYS
    ? `Un bloque admite hasta ${MAX_DAYS} días de entreno y este tendría ${days.length}.${perWeek ? ` Con ${perWeek} por semana caben ${Math.floor(MAX_DAYS / perWeek)} semanas.` : ''}`
    : null;

/** Problems the backend would reject, in Spanish, so the coach sees them before saving. */
export function programProblems(program: Program): string[] {
  const problems: string[] = [];
  if (!program.name.trim()) problems.push('Ponle un nombre.');
  const many = tooManyDays(program);
  if (many) problems.push(many);
  for (const day of program.days) {
    const where = `Semana ${day.week}, ${WEEKDAY_LABELS[day.dayIndex - 1]}`;
    if (!day.name.trim()) problems.push(`${where}: el día necesita un nombre.`);
    if (day.exercises.length > MAX_EXERCISES_PER_DAY)
      problems.push(`${where}: demasiados ejercicios.`);
    day.exercises.forEach((e, i) => {
      if (!(e.sets >= 1 && e.sets <= 20))
        problems.push(`${where}, ejercicio ${i + 1}: las series van de 1 a 20.`);
      if (e.repsMin != null && e.repsMax != null && e.repsMin > e.repsMax)
        problems.push(
          `${where}, ejercicio ${i + 1}: las repeticiones mínimas superan a las máximas.`,
        );
      if (e.targetRpe != null && (e.targetRpe < 1 || e.targetRpe > 10))
        problems.push(`${where}, ejercicio ${i + 1}: el RPE va de 1 a 10.`);
      if (e.targetRir != null && (e.targetRir < 0 || e.targetRir > 10))
        problems.push(`${where}, ejercicio ${i + 1}: el RIR va de 0 a 10.`);
    });
  }
  return problems;
}

export function publishProblems(program: Program): string[] {
  const problems = programProblems(program);
  if (!program.days.length)
    problems.push('Añade al menos una sesión antes de marcarlo como listo.');
  for (const day of program.days) {
    if (!day.exercises.length)
      problems.push(
        `${program.weeks > 1 ? `Semana ${day.week}, ` : ''}${WEEKDAY_LABELS[day.dayIndex - 1]}: la sesión está vacía. Añade ejercicios o quítala.`,
      );
  }
  return problems;
}

export function isProgramDraft(value: unknown): value is Program {
  if (!value || typeof value !== 'object') return false;
  const p = value as Record<string, unknown>;
  return (
    (p.id === null || typeof p.id === 'string') &&
    typeof p.name === 'string' &&
    (p.notes === null || typeof p.notes === 'string') &&
    typeof p.weeks === 'number' &&
    Number.isInteger(p.weeks) &&
    p.weeks >= 1 &&
    p.weeks <= MAX_WEEKS &&
    (p.updatedAt == null || typeof p.updatedAt === 'string') &&
    (p.status === 'DRAFT' || p.status === 'READY' || p.status === undefined) &&
    Array.isArray(p.days) &&
    // Every slot of every week: a draft over the server's limit is mended, not thrown away.
    p.days.length <= MAX_WEEKS * 7 &&
    p.days.every((day: unknown) => {
      if (!day || typeof day !== 'object') return false;
      const d = day as Record<string, unknown>;
      return (
        typeof d.name === 'string' &&
        (d.notes == null || typeof d.notes === 'string') &&
        typeof d.week === 'number' &&
        Number.isInteger(d.week) &&
        d.week >= 1 &&
        d.week <= MAX_WEEKS &&
        typeof d.dayIndex === 'number' &&
        Number.isInteger(d.dayIndex) &&
        d.dayIndex >= 1 &&
        d.dayIndex <= 7 &&
        Array.isArray(d.exercises) &&
        d.exercises.length <= MAX_EXERCISES_PER_DAY &&
        d.exercises.every((exercise: unknown) => {
          if (!exercise || typeof exercise !== 'object') return false;
          const e = exercise as Record<string, unknown>;
          return (
            typeof e.exerciseId === 'string' &&
            typeof e.sets === 'number' &&
            ['exerciseName', 'variantGrip', 'variantMachine', 'loadHint', 'notes'].every(
              (key) => e[key] == null || typeof e[key] === 'string',
            ) &&
            ['repsMin', 'repsMax', 'targetRpe', 'targetRir', 'restSeconds', 'supersetGroup'].every(
              (key) => e[key] == null || typeof e[key] === 'number',
            )
          );
        })
      );
    })
  );
}

// ---- API ----

const keys = {
  list: ['coach', 'programs'] as const,
  one: (id: string) => ['coach', 'programs', id] as const,
  usage: ['coach', 'programs', 'exercise-usage'] as const,
};

const programPath = (id: string) => `/coach/programs/${encodeURIComponent(id)}`;

export const useCoachPrograms = (enabled = true) =>
  useQuery({
    enabled,
    queryKey: keys.list,
    queryFn: async () => (await api.get<ProgramSummary[]>('/coach/programs')).data,
  });

export const useCoachProgram = (id: string | null) =>
  useQuery({
    queryKey: keys.one(id ?? ''),
    enabled: id != null,
    retry: false,
    queryFn: async () => (await api.get<Program>(programPath(id as string))).data,
  });

/** How the server sums up one exercise across the coach's most recently edited library programs. */
export interface ExerciseUse {
  exerciseId: string;
  exerciseName: string | null;
  times: number;
  sets: number;
  repsMin: number | null;
  repsMax: number | null;
}

/** The exercises the coach prescribes most, leaving out the program open ({@code exclude}), in one request. */
export const useExerciseUsage = (exclude: string | null) =>
  useQuery({
    queryKey: [...keys.usage, exclude],
    staleTime: 5 * 60_000,
    queryFn: async () =>
      (
        await api.get<ExerciseUse[]>('/coach/programs/exercise-usage', {
          params: exclude ? { exclude } : undefined,
        })
      ).data,
  });

export function useSaveProgram() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (program: Program) => {
      const body = { ...program, id: undefined };
      return program.id
        ? (await api.put<Program>(programPath(program.id), body)).data
        : (await api.post<Program>('/coach/programs', body)).data;
    },
    onSuccess: (saved) => {
      if (saved.id) queryClient.setQueryData(keys.one(saved.id), saved);
      void queryClient.invalidateQueries({ queryKey: keys.usage });
      return queryClient.invalidateQueries({ queryKey: keys.list, exact: true });
    },
    onError: (error, program) => {
      if (program.id && isAxiosError(error) && error.response?.status === 409)
        void queryClient.invalidateQueries({ queryKey: keys.one(program.id) });
    },
  });
}

export function useDuplicateProgram() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) =>
      (await api.post<Program>(`${programPath(id)}/duplicate`)).data,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: keys.usage });
      return queryClient.invalidateQueries({ queryKey: keys.list, exact: true });
    },
  });
}

export function useDeleteProgram() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(programPath(id));
    },
    onSuccess: (_data, id) => {
      queryClient.removeQueries({ queryKey: keys.one(id) });
      void queryClient.invalidateQueries({ queryKey: keys.usage });
      return queryClient.invalidateQueries({ queryKey: keys.list, exact: true });
    },
  });
}

// ---- Assignment to a client ----

/** A program copied to a client; {@link programId} is the client's copy. */
export interface ProgramAssignment {
  id: string;
  programId: string;
  sourceProgramId: string | null;
  programName: string;
  weeks: number;
  startDate: string;
  status: 'ACTIVE' | 'SCHEDULED' | 'ENDED';
  createdAt: string;
  endedAt: string | null;
  effectiveUntil?: string | null;
  /** What a week written by hand gave them, rather than a template. */
  ownWeek?: boolean;
}

const assignmentsKey = (linkId: string) => ['coach', 'clients', linkId, 'programs'] as const;
const assignmentsPath = (linkId: string) => `/coach/clients/${encodeURIComponent(linkId)}/programs`;

export const useClientAssignments = (linkId: string, enabled = true) =>
  useQuery({
    enabled,
    queryKey: assignmentsKey(linkId),
    queryFn: async () => (await api.get<ProgramAssignment[]>(assignmentsPath(linkId))).data,
  });

export function useAssignProgram(linkId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (request: {
      programId: string;
      startDate: string;
      programUpdatedAt?: string | null;
      /** Clears the weeks written by hand where the template goes: they would cover it. */
      replaceWeeks?: boolean;
    }) => (await api.post<ProgramAssignment>(assignmentsPath(linkId), request)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['coach', 'clients'] }),
  });
}

export function useEndAssignment(linkId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (assignmentId: string) => {
      await api.post(`${assignmentsPath(linkId)}/${encodeURIComponent(assignmentId)}/end`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['coach', 'clients'] }),
  });
}

export const assignedProgramQuery = (linkId: string, assignmentId: string) => ({
  enabled: !!assignmentId,
  queryKey: [...assignmentsKey(linkId), assignmentId, 'plan'],
  queryFn: async () =>
    (await api.get<Program>(`${assignmentsPath(linkId)}/${encodeURIComponent(assignmentId)}/plan`))
      .data,
  retry: false,
});
export const useAssignedProgram = (linkId: string, assignmentId: string) =>
  useQuery(assignedProgramQuery(linkId, assignmentId));

export function useAdaptProgram(linkId: string, assignmentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (request: { program: Program; startDate: string }) =>
      (
        await api.post<ProgramAssignment>(
          `${assignmentsPath(linkId)}/${encodeURIComponent(assignmentId)}/adapt`,
          request,
        )
      ).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['coach', 'clients'] }),
  });
}
