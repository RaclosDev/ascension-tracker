import { CanceledError } from 'axios';
import type { QueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api, { memoryToken } from '@/api/client';
import { getWorkoutAccountRevision } from './accountIdentity';
import { markDayDone } from '../coach/today';
import { invalidateDiary } from '../nutrition/invalidateDiary';
import { nothingGoes } from '../pendingWrites';
import { useWorkoutStore } from './store';
import type { WorkoutPreferences } from './api';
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

async function postWorkout(record: CompletedWorkout): Promise<CompletedWorkout> {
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
async function saveGif(queryClient: QueryClient, id: string, gifUrl: string, stale: () => boolean) {
  try {
    const { data } = await api.get<{ exerciseGifs?: Record<string, string> }>(
      '/workout-preferences',
    );
    if (stale()) return;
    await api.put('/workout-preferences', {
      ...data,
      // Left out, the server keeps the ones it has.
      exerciseNotes: undefined,
      exerciseGifs: { ...data.exerciseGifs, [id]: gifUrl },
    });
    // The next preference changed here goes with the pictures of this copy.
    queryClient.setQueryData<WorkoutPreferences>(
      ['workoutPreferences'],
      (prefs) => prefs && { ...prefs, exerciseGifs: { ...prefs.exerciseGifs, [id]: gifUrl } },
    );
  } catch {
    // It can be chosen again in Ejercicios.
  }
}

/**
 * The server gives a new exercise its own id. One created mid-session may already be in a workout under
 * the id made here, so workouts always go out with the real one.
 */
export const serverExerciseIds = new Map<string, string>();
/** The same map serves an exercise merged into another: what was waiting to be saved goes with the one kept. */
export function exerciseIsNow(from: string, to: string) {
  for (const [id, known] of serverExerciseIds) if (known === from) serverExerciseIds.set(id, to);
  serverExerciseIds.set(from, to);
  useWorkoutStore.getState().replaceExerciseId(from, to);
}
export const withServerIds = <T extends { exerciseId: string }>(exercises: T[]): T[] =>
  exercises.map((ex) => {
    const exerciseId = serverExerciseIds.get(ex.exerciseId);
    return exerciseId ? { ...ex, exerciseId } : ex;
  });

/** Creates on the server the exercises made offline and puts their real id wherever they are used. */
async function sendPendingExercises(
  queryClient: QueryClient,
  stale: () => boolean,
): Promise<boolean> {
  const pending = useWorkoutStore.getState().pendingExercises;
  if (pending.length === 0) return false;
  // A creation whose answer was lost is already there: it is found by name instead of made twice.
  const existing = (await api.get<Exercise[]>('/workouts/custom-exercises')).data;
  // Another account came in meanwhile: they are not of that one.
  if (stale()) return true;
  for (const exercise of pending) {
    let saved = existing.find((ex) => sameName(ex.name, exercise.name));
    try {
      saved ??= (await api.post<Exercise>('/workouts/custom-exercises', exercise)).data;
    } catch (error) {
      if (stale() || nothingGoes(error)) throw error;
      // The server fails with this one: the rest does not wait for it.
      if (!workoutRefused(error)) continue;
      // Its workouts cannot go without it: they say why instead of waiting for ever.
      const reason = `el ejercicio «${exercise.name}» no se ha podido crear. ${refusal(error)}`;
      const { outbox, refusePendingWorkout } = useWorkoutStore.getState();
      for (const { record } of outbox)
        if (record.exercises.some((ex) => ex.exerciseId === exercise.id))
          refusePendingWorkout(record.clientSessionId, reason);
      continue;
    }
    if (stale()) return true;
    if (exercise.gifUrl && saved?.id) await saveGif(queryClient, saved.id, exercise.gifUrl, stale);
    if (stale()) return true;
    const store = useWorkoutStore.getState();
    if (saved?.id && saved.id !== exercise.id) {
      serverExerciseIds.set(exercise.id, saved.id);
      // Its name has to be there before the one made here goes.
      const known = { ...exercise, ...saved, custom: true };
      queryClient.setQueryData<Exercise[]>(
        ['customExercises'],
        (list) => list && [...list.filter((ex) => ex.id !== known.id), known],
      );
      store.replaceExerciseId(exercise.id, saved.id);
    }
    store.removePendingExercise(exercise.id);
  }
  return true;
}

/**
 * Before saving anything else that uses them: under the id made here, the server would keep an exercise
 * it does not know. Only from a mutation of WORKOUT_WRITES, so the queue is not sending them too.
 */
export async function sendExercisesOf(
  queryClient: QueryClient,
  exercises: { exerciseId: string }[],
): Promise<void> {
  const waiting = () => {
    const { pendingExercises } = useWorkoutStore.getState();
    return exercises.some((ex) => pendingExercises.some((p) => p.id === ex.exerciseId));
  };
  if (!waiting()) return;
  const revision = getWorkoutAccountRevision();
  const stale = () => revision !== getWorkoutAccountRevision();
  await sendPendingExercises(queryClient, stale);
  if (stale()) throw new CanceledError('Session changed before the write');
  void queryClient.invalidateQueries({ queryKey: ['customExercises'] });
  if (waiting()) throw new Error('The server has not taken the exercise');
}

/** An exercise created mid-session goes before the workout that uses it. */
export const WORKOUT_WRITES = { id: 'workout-writes' };

/** After the workout writes already under way, and before the ones that come later. */
export const inWorkoutTurn = <T>(queryClient: QueryClient, task: () => Promise<T>): Promise<T> =>
  queryClient
    .getMutationCache()
    .build<T, Error, void, unknown>(queryClient, {
      ...queryClient.defaultMutationOptions(),
      scope: WORKOUT_WRITES,
      meta: { ownNotice: true },
      mutationFn: task,
    })
    .execute();

let running: Promise<void> | null = null;
const noticeOf = (id: string) => `workout-saving:${id}`;

function refresh(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: ['workoutHistory'] });
  void queryClient.invalidateQueries({ queryKey: ['recentWorkouts'] });
  // Home offers the prescribed session until this refresh says it is done, and the day's food targets
  // are now those of a training day.
  void invalidateDiary(queryClient);
}

/**
 * Ends the session at the tap: the workout goes to the queue of this device, the session closes and it
 * is sent from there. The queue keeps it until the server confirms it.
 */
export function finishSession(queryClient: QueryClient, record: CompletedWorkout): void {
  const store = useWorkoutStore.getState();
  const id = store.queueWorkout({ ...record, exercises: withServerIds(record.exercises) });
  store.clearActiveWorkout();
  if (!memoryToken || memoryToken === 'offline-session' || !navigator.onLine) return;
  useWorkoutStore.setState({ justFinished: id });
  // The same notice says then that it is saved.
  toast.loading('Guardando…', { id: noticeOf(id) });
  void flushWorkoutOutbox(queryClient);
}

async function flush(queryClient: QueryClient): Promise<void> {
  const revision = getWorkoutAccountRevision();
  const stale = () => revision !== getWorkoutAccountRevision();
  let sent = 0;
  const tried = new Set<string>();
  // Read again each time: one finished while another was on its way goes out in the same pass.
  const next = () => {
    const { outbox, pendingExercises } = useWorkoutStore.getState();
    return outbox.find(
      ({ record, refused }) =>
        !refused &&
        !tried.has(record.clientSessionId) &&
        !record.exercises.some((ex) => pendingExercises.some((p) => p.id === ex.exerciseId)),
    )?.record;
  };
  try {
    if (await sendPendingExercises(queryClient, stale))
      void queryClient.invalidateQueries({ queryKey: ['customExercises'] });
    for (let record = next(); record && !stale(); record = next()) {
      const id = record.clientSessionId;
      tried.add(id);
      let saved: CompletedWorkout;
      try {
        saved = await postWorkout(record);
      } catch (error) {
        if (stale() || nothingGoes(error)) throw error;
        // The server fails with this one: it waits for the next try without holding the rest.
        if (!workoutRefused(error)) continue;
        useWorkoutStore.getState().refusePendingWorkout(id, refusal(error));
        toast.error(`«${record.name}» sigue en este móvil: el servidor no lo ha aceptado.`);
        continue;
      }
      if (stale()) return;
      // Before it leaves the queue, or Hoy would offer the session again until it is read back.
      if (record.programDayId && saved?.id) markDayDone(queryClient, record.programDayId, saved.id);
      useWorkoutStore.getState().removePendingWorkout(id);
      if (id === useWorkoutStore.getState().justFinished) {
        toast.success('Entrenamiento guardado', { id: noticeOf(id) });
        useWorkoutStore.setState({ justFinished: null });
        refresh(queryClient);
      } else sent++;
    }
  } catch {
    // Still no connection: everything stays queued for the next try.
  } finally {
    // Not through: the list of pending workouts says it and stays.
    const { justFinished } = useWorkoutStore.getState();
    if (justFinished) {
      toast.dismiss(noticeOf(justFinished));
      useWorkoutStore.setState({ justFinished: null });
    }
    if (sent > 0) {
      refresh(queryClient);
      toast.success(sent === 1 ? 'Entreno pendiente enviado' : `${sent} entrenos enviados`);
    }
  }
}

export const hasPendingWorkouts = () => {
  const { outbox, pendingExercises } = useWorkoutStore.getState();
  return pendingExercises.length > 0 || outbox.some((item) => !item.refused);
};

/** Sends the queue once at a time, also across tabs. Without a session or anything queued, nothing. */
export function flushWorkoutOutbox(queryClient: QueryClient): Promise<void> {
  if (running) return running;
  if (!hasPendingWorkouts() || !memoryToken || memoryToken === 'offline-session')
    return Promise.resolve();
  const task = () => inWorkoutTurn(queryClient, () => flush(queryClient));
  running = (
    typeof navigator.locks?.request === 'function'
      ? navigator.locks.request('ascension_workout_outbox', task)
      : task()
  ).finally(() => {
    running = null;
  });
  return running;
}
