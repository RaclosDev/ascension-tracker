import { useSyncExternalStore } from 'react';
import { get as read, set as save, del as remove } from 'idb-keyval';
import type { StateStorage } from 'zustand/middleware';
import { DEMO } from '../../demo/mode';
import { validatePersistedWorkout } from './persistedState';

// The demo's session lives in memory: it never reaches the storage the real account uses on this device.
const get = <T>(name: string) => (DEMO ? Promise.resolve(undefined) : read<T>(name));
const set = (name: string, value: string) => (DEMO ? Promise.resolve() : save(name, value));
const del = (name: string) => (DEMO ? Promise.resolve() : remove(name));

let persistenceError: string | null = null;
const listeners = new Set<() => void>();
const LEGACY_OWNER_KEY = 'ascension_workout_legacy_owner';
export const UNBOUND_WORKOUT_KEY = 'ascension-workout-unbound';
const ACCOUNT_PREFIX = 'ascension-workout-account:';
let legacyOwner: string | null | undefined;
let unclaimedBackup: string | null = null;
const latestValues = new Map<string, string>();
const pendingWrites = new Map<string, Promise<void>>();
const unsaved = new Set<string>();
/** Of accounts deleted from here: the store still open until the session closes does not write them again. */
const forgotten = new Set<string>();

// Two tabs with the same session open would overwrite each other, the last write winning. Every write is
// announced to the other tabs, which pick it up and follow it, so they edit one session instead of two.
const TAB_ID = Math.random().toString(36).slice(2);
const remoteListeners = new Set<(name: string) => void>();
let channel: BroadcastChannel | null = null;
try {
  if (!DEMO && typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel('ascension-workout-sync');
    channel.onmessage = (event: MessageEvent<{ name?: unknown; from?: unknown }>) => {
      const { name, from } = event.data ?? {};
      if (typeof name !== 'string' || from === TAB_ID) return;
      void get<string>(name)
        .then((value) => {
          if (!value) return;
          latestValues.set(name, value);
          remoteListeners.forEach((listener) => listener(name));
        })
        .catch(() => undefined);
    };
  }
} catch {
  channel = null;
}
/** Calls back when another tab saved the session stored under `name`. */
export const onRemoteWorkoutChange = (listener: (name: string) => void) => {
  remoteListeners.add(listener);
  return () => {
    remoteListeners.delete(listener);
  };
};
/** Same state regardless of the order of its keys, so a tab following another one does not echo it back. */
const canonical = (value: string): string => {
  try {
    return JSON.stringify(JSON.parse(value), (_key, v: unknown) =>
      v && typeof v === 'object' && !Array.isArray(v)
        ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
        : v,
    );
  } catch {
    return value;
  }
};
export const workoutAccountKey = (email: string) =>
  `${ACCOUNT_PREFIX}${encodeURIComponent(email.trim().toLowerCase())}`;
export const registerLegacyWorkoutOwner = (email: string | null) => {
  if (DEMO || legacyOwner !== undefined) return;
  try {
    const stored = localStorage.getItem(LEGACY_OWNER_KEY);
    legacyOwner = stored
      ? stored === 'unclaimed'
        ? null
        : stored
      : email?.trim().toLowerCase() || null;
    if (!stored) localStorage.setItem(LEGACY_OWNER_KEY, legacyOwner ?? 'unclaimed');
  } catch {
    legacyOwner = email?.trim().toLowerCase() || null;
  }
};
export const useUnclaimedWorkoutBackup = () =>
  useSyncExternalStore(
    subscribe,
    () => unclaimedBackup,
    () => null,
  );
const reportFailure = () => {
  persistenceError =
    'No se puede guardar el entrenamiento en este dispositivo. No cierres la aplicación hasta guardarlo en el servidor.';
  listeners.forEach((listener) => listener());
};
const clearFailure = () => {
  if (persistenceError === null) return;
  persistenceError = null;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export const useWorkoutPersistenceError = () =>
  useSyncExternalStore(
    subscribe,
    () => persistenceError,
    () => null,
  );

export const workoutStorage: StateStorage = {
  getItem: async (name) => {
    if (name === UNBOUND_WORKOUT_KEY) return null;
    if (latestValues.has(name)) return latestValues.get(name) ?? null;
    try {
      let value = await get<string>(name);
      if (!value && name.startsWith(ACCOUNT_PREFIX)) {
        const legacy =
          (await get<string>('ascension-workout-v1')) || (await get<string>('forja-v1'));
        if (legacy && legacyOwner && name === workoutAccountKey(legacyOwner)) {
          value = validatePersistedWorkout(legacy);
          latestValues.set(name, value);
          try {
            await set(name, value);
            await Promise.all([del('ascension-workout-v1'), del('forja-v1')]);
          } catch {
            reportFailure();
          }
        } else if (legacy && !legacyOwner) {
          unclaimedBackup = legacy;
          listeners.forEach((listener) => listener());
        }
      }
      if (!value && name === 'ascension-workout-v1') {
        value = await get<string>('forja-v1');
        if (value) {
          value = validatePersistedWorkout(value);
          try {
            await set(name, value);
            await del('forja-v1');
          } catch {
            reportFailure();
          }
        }
      }
      return value ? validatePersistedWorkout(value) : null;
    } catch {
      reportFailure();
      return null;
    }
  },
  setItem: async (name, value) => {
    if (name === UNBOUND_WORKOUT_KEY || forgotten.has(name)) return;
    const previous = latestValues.get(name);
    // Nothing new (for instance, this tab just followed another one): no write and no echo to the others.
    if (
      previous !== undefined &&
      !unsaved.has(name) &&
      (previous === value || canonical(previous) === canonical(value))
    )
      return;
    latestValues.set(name, value);
    const pending = (pendingWrites.get(name) ?? Promise.resolve()).then(async () => {
      try {
        await set(name, value);
        unsaved.delete(name);
        clearFailure();
        channel?.postMessage({ name, from: TAB_ID });
      } catch {
        unsaved.add(name);
        reportFailure();
      }
    });
    pendingWrites.set(name, pending);
    await pending;
    if (pendingWrites.get(name) === pending) pendingWrites.delete(name);
  },
  removeItem: async (name) => {
    latestValues.delete(name);
    await pendingWrites.get(name);
    try {
      await del(name);
    } catch {
      reportFailure();
    }
  },
};

/** The account is gone: its session, its queue and what it kept here go with it. */
export async function forgetWorkoutAccount(email: string) {
  const name = workoutAccountKey(email);
  forgotten.add(name);
  await workoutStorage.removeItem(name);
}
