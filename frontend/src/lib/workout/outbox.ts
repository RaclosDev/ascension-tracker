import type { QueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api, { memoryToken } from '@/api/client';
import { getWorkoutAccountRevision } from './accountIdentity';
import { invalidateDiary } from '../nutrition/invalidateDiary';
import { useWorkoutStore } from './store';
import type { CompletedWorkout, Exercise } from './types';

/**
 * What the athlete finished without coverage: the workout waits in the persisted store (one per
 * account) and leaves it only when the server confirms it, even if the app was closed meanwhile.
 */

/** The server read the workout and refused it: trying again with better signal will not help. */
export function workoutRefused(error: unknown): boolean {
  const status = (error as { response?: { status?: number } } | null)?.response?.status;
  return !!status && status >= 400 && status < 500 && ![401, 408, 429].includes(status);
}

/**
 * Same session and same content, same key: a repeat after a lost answer is recognised by the server
 * even from another tab or after closing the app.
 */
async function saveKey(clientSessionId: string, body: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body));
  const hash = Array.from(new Uint8Array(digest).slice(0, 12), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  return `workout:${clientSessionId.replace(/[^A-Za-z0-9_-]/g, '')}:${hash}`;
}

export async function postWorkout(record: CompletedWorkout): Promise<CompletedWorkout> {
  if (!record.clientSessionId) return (await api.post<CompletedWorkout>('/workouts', record)).data;
  const key = await saveKey(record.clientSessionId, JSON.stringify(record));
  return (
    await api.post<CompletedWorkout>('/workouts', record, { headers: { 'Idempotency-Key': key } })
  ).data;
}

const sameName = (a: string, b: string) =>
  a.trim().toLocaleLowerCase('es') === b.trim().toLocaleLowerCase('es');

/** Why the server did not take it, in its own words. */
export const refusal = (error: unknown): string => {
  const data = (error as { response?: { data?: { error?: string; message?: string } } }).response
    ?.data;
  return data?.error || data?.message || 'El servidor no lo ha aceptado.';
};

/** The picture is a preference of its own; without it the exercise is still good. */
async function saveGif(id: string, gifUrl: string) {
  try {
    const { data } = await api.get<{ exerciseGifs?: Record<string, string> }>(
      '/workout-preferences',
    );
    await api.put('/workout-preferences', {
      ...data,
      // Left out, the server keeps the ones it has.
      exerciseNotes: undefined,
      exerciseGifs: { ...data.exerciseGifs, [id]: gifUrl },
    });
  } catch {
    // It can be chosen again in Ejercicios.
  }
}

/**
 * The server gives a new exercise its own id. One created mid-session may already be in a workout under
 * the id made here, so workouts always go out with the real one.
 */
export const serverExerciseIds = new Map<string, string>();
export const withServerIds = <T extends { exerciseId: string }>(exercises: T[]): T[] =>
  exercises.map((ex) => {
    const exerciseId = serverExerciseIds.get(ex.exerciseId);
    return exerciseId ? { ...ex, exerciseId } : ex;
  });

/** Creates on the server the exercises made offline and puts their real id wherever they are used. */
export async function sendPendingExercises(stale: () => boolean): Promise<boolean> {
  const pending = useWorkoutStore.getState().pendingExercises;
  if (pending.length === 0) return false;
  // A creation whose answer was lost is already there: it is found by name instead of made twice.
  const existing = (await api.get<Exercise[]>('/workouts/custom-exercises')).data;
  for (const exercise of pending) {
    let saved = existing.find((ex) => sameName(ex.name, exercise.name));
    try {
      saved ??= (await api.post<Exercise>('/workouts/custom-exercises', exercise)).data;
    } catch (error) {
      if (!workoutRefused(error) || stale()) throw error;
      // Its workouts cannot go without it: they say why instead of waiting for ever.
      const reason = `el ejercicio «${exercise.name}» no se ha podido crear. ${refusal(error)}`;
      const { outbox, refusePendingWorkout } = useWorkoutStore.getState();
      for (const { record } of outbox)
        if (record.exercises.some((ex) => ex.exerciseId === exercise.id))
          refusePendingWorkout(record.clientSessionId, reason);
      continue;
    }
    if (stale()) return true;
    if (exercise.gifUrl && saved?.id) await saveGif(saved.id, exercise.gifUrl);
    if (stale()) return true;
    const store = useWorkoutStore.getState();
    if (saved?.id && saved.id !== exercise.id) {
      serverExerciseIds.set(exercise.id, saved.id);
      store.replaceExerciseId(exercise.id, saved.id);
    }
    store.removePendingExercise(exercise.id);
  }
  return true;
}

let running: Promise<void> | null = null;

async function flush(queryClient: QueryClient): Promise<void> {
  const revision = getWorkoutAccountRevision();
  const stale = () => revision !== getWorkoutAccountRevision();
  let sent = 0;
  try {
    if (await sendPendingExercises(stale))
      void queryClient.invalidateQueries({ queryKey: ['customExercises'] });
    const { outbox, pendingExercises } = useWorkoutStore.getState();
    for (const { record, refused } of outbox) {
      if (stale()) return;
      if (refused) continue;
      if (record.exercises.some((ex) => pendingExercises.some((p) => p.id === ex.exerciseId)))
        continue;
      try {
        await postWorkout(record);
      } catch (error) {
        if (!workoutRefused(error) || stale()) throw error;
        useWorkoutStore.getState().refusePendingWorkout(record.clientSessionId, refusal(error));
        toast.error(`«${record.name}» sigue en este móvil: el servidor no lo ha aceptado.`);
        continue;
      }
      if (stale()) return;
      useWorkoutStore.getState().removePendingWorkout(record.clientSessionId);
      sent++;
    }
  } catch {
    // Still no connection: everything stays queued for the next try.
  } finally {
    if (sent > 0) {
      void queryClient.invalidateQueries({ queryKey: ['workoutHistory'] });
      void queryClient.invalidateQueries({ queryKey: ['recentWorkouts'] });
      void invalidateDiary(queryClient);
      toast.success(sent === 1 ? 'Entreno pendiente enviado' : `${sent} entrenos enviados`);
    }
  }
}

const hasPendingWrites = () => {
  const { outbox, pendingExercises } = useWorkoutStore.getState();
  return pendingExercises.length > 0 || outbox.some((item) => !item.refused);
};

/** Sends the queue once at a time, also across tabs. Without a session or anything queued, nothing. */
export function flushWorkoutOutbox(queryClient: QueryClient): Promise<void> {
  if (running) return running;
  if (!hasPendingWrites() || !memoryToken || memoryToken === 'offline-session')
    return Promise.resolve();
  const task = () => flush(queryClient);
  running = (
    typeof navigator.locks?.request === 'function'
      ? navigator.locks.request('ascension_workout_outbox', task)
      : task()
  ).finally(() => {
    running = null;
  });
  return running;
}
