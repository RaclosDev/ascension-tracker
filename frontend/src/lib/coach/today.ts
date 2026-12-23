import { useMemo } from 'react';
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import api from '../../api/client';
import type { ProgramExercise } from './coachPrograms';
import { useWorkoutStore, type PrescribedDay } from '../workout/store';
import { useLocalToday } from '../../hooks/use-local-today';
import { doseUnit } from '../workout/hold';
import { kmOf, loadText, prescribedSet, protocolText } from './prescription';

/** Mirrors the backend ProgramDtos.TodayDay: the prescribed day, with its id for linking the workout. */
export interface TodayDay {
  id: string;
  week: number;
  dayIndex: number;
  name: string;
  notes: string | null;
  exercises: ProgramExercise[];
}

/** One active program on a date, as the client sees it. */
export interface TodayPlan {
  assignmentId: string;
  programId: string;
  programName: string;
  programNotes?: string | null;
  coachName: string | null;
  startDate: string;
  weeks: number;
  phase: 'UPCOMING' | 'ACTIVE' | 'FINISHED';
  week: number | null;
  dayIndex: number | null;
  day: TodayDay | null;
  completedWorkoutId: string | null;
  /** This week's other days not done yet, so a session can be moved to today. */
  otherDays: TodayDay[];
}

/** The device's calendar day: the server's may differ near midnight. */
export function localIsoDate(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const todayKey = (date: string) => ['coaching', 'today', date] as const;

export const todayPlansQuery = (date: string) =>
  queryOptions({
    queryKey: todayKey(date),
    queryFn: async () => (await api.get<TodayPlan[]>('/coaching/today', { params: { date } })).data,
    staleTime: 5 * 60 * 1000,
  });

/** In place of a workout's id: done, and still on this device. */
export const WAITING_WORKOUT = 'waiting';

const withDayDone = (plans: TodayPlan[], dayId: string, workoutId: string) =>
  plans.map((plan) => ({
    ...plan,
    completedWorkoutId:
      plan.day?.id === dayId ? (plan.completedWorkoutId ?? workoutId) : plan.completedWorkoutId,
    otherDays: plan.otherDays.filter((day) => day.id !== dayId),
  }));

/** The server has the workout of that day: it stops being offered without reading the plan again. */
export const markDayDone = (queryClient: QueryClient, dayId: string, workoutId: string) =>
  queryClient.setQueriesData<TodayPlan[]>({ queryKey: ['coaching', 'today'] }, (plans) =>
    Array.isArray(plans) ? withDayDone(plans, dayId, workoutId) : plans,
  );

/** Today's plans, counting as done the sessions that are finished and not sent yet. */
export function useTodayPlans() {
  const plans = useQuery(todayPlansQuery(useLocalToday()));
  const outbox = useWorkoutStore((s) => s.outbox);
  const data = useMemo(() => {
    const days = outbox?.flatMap(({ record }) => record.programDayId ?? []) ?? [];
    return Array.isArray(plans.data)
      ? days.reduce((list, day) => withDayDone(list, day, WAITING_WORKOUT), plans.data)
      : plans.data;
  }, [plans.data, outbox]);
  return { ...plans, data };
}

export function useLeaveProgram() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (assignmentId: string) => {
      await api.post(`/coaching/programs/${assignmentId}/end`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['coaching', 'today'] }),
  });
}

export const restLabel = (seconds: number) =>
  seconds >= 60
    ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
    : `${seconds} s`;

/** The coach's targets for one exercise, in one line: "6–8 reps · RPE 8 · descanso 2:00". */
export function prescriptionText(e: ProgramExercise): string {
  if (e.prescription?.sets?.length)
    return [
      protocolText(e),
      e.restSeconds != null && `descanso ${restLabel(e.restSeconds)}`,
      e.notes,
    ]
      .filter(Boolean)
      .join(' · ');
  const unit = doseUnit(e) || 'reps';
  const parts: string[] = [];
  if (e.repsMin != null && e.repsMax != null && e.repsMin !== e.repsMax) {
    parts.push(`${e.repsMin}–${e.repsMax} ${unit}`);
  } else if (e.repsMin != null || e.repsMax != null) {
    parts.push(`${e.repsMin ?? e.repsMax} ${unit}`);
  }
  if (e.targetRpe != null) parts.push(`RPE ${e.targetRpe}`);
  if (e.targetRir != null) parts.push(`RIR ${e.targetRir}`);
  if (e.restSeconds != null) parts.push(`descanso ${restLabel(e.restSeconds)}`);
  if (e.prescription?.load) parts.push(loadText(e.prescription.load));
  else if (e.loadHint) parts.push(e.loadHint);
  if (e.notes) parts.push(e.notes);
  return parts.join(' · ');
}

export function toPrescribedDay(day: TodayDay): PrescribedDay {
  return {
    id: day.id,
    name: day.name,
    exercises: day.exercises.map((e) => ({
      exerciseId: e.exerciseId,
      name: e.exerciseName,
      variant:
        e.variantGrip || e.variantMachine
          ? { grip: e.variantGrip ?? undefined, machine: e.variantMachine ?? undefined }
          : undefined,
      sets: e.sets,
      cardio: doseUnit(e) === 'min' ? { distance: kmOf(e.loadHint) } : undefined,
      reps: e.repsMin ?? e.repsMax,
      targets: Array.from({ length: e.sets }, (_, i) => {
        const target = prescribedSet(e, i);
        return {
          weight: target.weight,
          reps: target.min,
          repsMax: target.max,
          type: target.warmup ? ('warmup' as const) : ('normal' as const),
          label: target.text,
          effort: target.effort,
          top: target.top,
          fromTop: target.fromTop,
        };
      }),
      protocol: protocolText(e),
      restSeconds: e.restSeconds,
      supersetGroup: e.supersetGroup,
      // The rest has its own control in the session; the note is only what the coach wrote.
      notes: e.notes ?? '',
    })),
  };
}
