import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '../../api/client';
import { unsentUntil } from '../unsent';
import { KEPT_WRITE_MS, useLastWrite } from '../lastWrite';
import { apiErrorMessage, type CoachClient } from './api';
import type { ProgramDay } from './coachPrograms';

export interface CoachSetup {
  goalFocus?: 'GENERAL' | 'PERFORMANCE' | 'MAINTAIN' | 'WEIGHT_CHANGE' | null;
  services: { training: boolean; nutrition: boolean; progress: boolean };
  goal: string | null;
  experience: string | null;
  trainingDays: number | null;
  equipment: string | null;
  reviewed: boolean;
  /** Set only when this athlete works with a different effort method than the coach's usual one. */
  effortMethod?: 'RIR' | 'RPE' | 'NONE' | null;
  /** Daily steps the coach asks for; the athlete sees it when logging their steps. */
  stepGoal?: number | null;
  /** Daily kcal agreed at sign-up; the first meal plan starts from it. */
  kcalGoal?: number | null;
  /** Weight agreed with the athlete; the coach's progress reads against it. */
  goalWeight?: number | null;
  /** Where that goal counts from when it is not the athlete's own start. The server sets it. */
  goalStart?: number | null;
  /** From Friday on, an unprepared next week is this one repeated and published. */
  repeatWeeks?: boolean | null;
}

export interface AvoidedExercise {
  exerciseId: string;
  name: string | null;
  reason: string | null;
}

/** The names of the exercises of a program that are ruled out for an athlete, each once. */
export const avoidedIn = (
  program: { days: ProgramDay[] } | undefined,
  avoided: AvoidedExercise[] | undefined,
) =>
  (avoided ?? [])
    .filter(({ exerciseId }) =>
      program?.days.some((day) => day.exercises.some((e) => e.exerciseId === exerciseId)),
    )
    .map(({ name, exerciseId }) => name ?? exerciseId);

/** What the coach keeps to themselves about one athlete. The athlete never receives it. */
export interface CoachNotes {
  pinnedNote: string | null;
  avoidedExercises: AvoidedExercise[];
}

export const SERVICE_LABELS = {
  training: 'Entrenamiento',
  nutrition: 'Nutrición',
  progress: 'Seguimiento corporal',
};

export const emptySetup = (): CoachSetup => ({
  services: { training: true, nutrition: false, progress: false },
  goal: '',
  experience: '',
  trainingDays: null,
  equipment: '',
  reviewed: false,
});

export const serviceNames = (setup: CoachSetup) =>
  (Object.keys(SERVICE_LABELS) as (keyof typeof SERVICE_LABELS)[])
    .filter((key) => setup.services[key])
    .map((key) => SERVICE_LABELS[key])
    .join(' · ');

/**
 * Saves only what changes of the agreement. It goes whole in one request, so each write waits for the one
 * before and is completed with what there is by then: two parts of it saved in a row do not undo each other.
 */
export function useSaveCoachSetup(
  link: CoachClient,
  /** Even if the screen is gone by then. */
  onRefused?: (change: Partial<CoachSetup>, error: unknown) => void,
) {
  const cache = useQueryClient();
  const { linkId } = link;
  const own = ['coach', 'clients', linkId];
  const all = ['coach', 'clients'];
  const latest = () =>
    cache.getQueryData<CoachClient>(own)?.setup ??
    cache.getQueryData<CoachClient[]>(all)?.find((item) => item.linkId === linkId)?.setup ??
    link.setup ??
    emptySetup();
  return useMutation({
    scope: { id: `coach:setup:${linkId}` },
    mutationFn: async (change: Partial<CoachSetup>) => {
      const setup: CoachSetup = { ...latest(), ...change };
      await api.put(`/coach/clients/${encodeURIComponent(linkId)}/setup`, setup);
      return setup;
    },
    onSuccess: async (setup) => {
      // A read that left before would put the old one back, and the next write starts from here.
      await cache.cancelQueries({ queryKey: all, exact: true });
      await cache.cancelQueries({ queryKey: own, exact: true });
      const saved = (item: CoachClient) => (item.linkId === linkId ? { ...item, setup } : item);
      cache.setQueryData<CoachClient>(own, (item) => item && saved(item));
      cache.setQueryData<CoachClient[]>(all, (list) => list?.map(saved));
      void cache.invalidateQueries({ queryKey: all });
    },
    onError: (error, change) => onRefused?.(change, error),
  });
}

const NO_NOTES: CoachNotes = { pinnedNote: null, avoidedExercises: [] };

/**
 * Saves only what changes of the coach's notes. The note and the exercises to avoid go in one request,
 * so each waits for the one before and is completed with what there is by then: neither undoes the other.
 */
export function useSaveCoachNotes(link: CoachClient) {
  const cache = useQueryClient();
  const { linkId } = link;
  const mutationKey = ['coach', 'notes', linkId];
  const current = () =>
    cache.getQueryData<CoachClient>(['coach', 'clients', linkId])?.notes ?? link.notes ?? NO_NOTES;
  const put = (change: (notes: CoachNotes) => CoachNotes) => {
    const changed = (item: CoachClient) =>
      item.linkId === linkId ? { ...item, notes: change(item.notes ?? NO_NOTES) } : item;
    cache.setQueryData<CoachClient>(['coach', 'clients', linkId], (item) => item && changed(item));
    cache.setQueryData<CoachClient[]>(['coach', 'clients'], (list) => list?.map(changed));
  };
  const write = useMutation({
    mutationKey,
    scope: { id: mutationKey.join(':') },
    gcTime: KEPT_WRITE_MS,
    meta: { ownNotice: true },
    onMutate: async (change: Partial<CoachNotes>) => {
      await cache.cancelQueries({ queryKey: ['coach', 'clients'], exact: true });
      await cache.cancelQueries({ queryKey: ['coach', 'clients', linkId], exact: true });
      const before = current();
      put((notes) => ({ ...notes, ...change }));
      return before;
    },
    mutationFn: async (change: Partial<CoachNotes>) => {
      const { pinnedNote, avoidedExercises } = { ...current(), ...change };
      await unsentUntil(
        api.put(`/coach/clients/${encodeURIComponent(linkId)}/notes`, {
          pinnedNote: pinnedNote ?? null,
          avoidedExercises: avoidedExercises ?? [],
        }),
      );
    },
    // A read that left before may have put the old ones back, and the next write starts from here.
    onSuccess: (_answer, change) => put((notes) => ({ ...notes, ...change })),
    onError: (error, change, before) => {
      // Only what was refused goes back to what it was.
      if (before)
        put((notes) => ({
          ...notes,
          ...('pinnedNote' in change && { pinnedNote: before.pinnedNote }),
          ...(change.avoidedExercises && { avoidedExercises: before.avoidedExercises }),
        }));
      toast.error(apiErrorMessage(error, 'No se pudo guardar'));
    },
    onSettled: () => {
      if (cache.isMutating({ mutationKey }) === 1)
        void cache.invalidateQueries({ queryKey: ['coach', 'clients'] });
    },
  });
  return {
    save: write.mutate,
    /** What there is now, for what is decided later than it was shown. */
    current,
    lastNote: useLastWrite<Partial<CoachNotes>>(mutationKey, (change) => 'pinnedNote' in change),
  };
}
