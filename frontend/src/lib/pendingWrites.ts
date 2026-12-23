import { useSyncExternalStore } from 'react';
import { isAxiosError } from 'axios';
import type { QueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api, { memoryToken } from '../api/client';
import { getWorkoutAccount, getWorkoutAccountRevision } from './workout/accountIdentity';
import { invalidateDiary } from './nutrition/invalidateDiary';
import { invalidateBodyViews } from './queries';

/**
 * Weights, steps and food written down: they are kept on this device, one list per account, from the tap
 * until the server answers, so that closing the app or losing coverage does not lose them. A finished workout has its own queue (`workout/outbox`).
 */
type PendingUrl = '/weights' | '/steps' | '/nutrition/logs';
export interface PendingWrite {
  /** The same entry again replaces the one waiting: one weight a day. */
  id: string;
  url: PendingUrl;
  body: Record<string, unknown>;
  /** Which time it was written: the same figure again is another write. */
  stamp?: string;
  /** A food taken back before knowing whether it arrived: it is found by its key and deleted. */
  undone?: true;
}

const PREFIX = 'ascension_pending_writes:';
const NONE: PendingWrite[] = [];
const listeners = new Set<() => void>();
let cached: {
  key: string;
  raw: string | null;
  list: PendingWrite[];
  shown: PendingWrite[];
  undone: PendingWrite[];
} | null = null;

const storageKey = () => {
  const account = getWorkoutAccount();
  return account ? PREFIX + encodeURIComponent(account.trim().toLowerCase()) : null;
};

function read(key = storageKey()): PendingWrite[] {
  if (!key) return NONE;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(key);
  } catch {
    return NONE;
  }
  if (cached?.key === key && cached.raw === raw) return cached.list;
  let list = NONE;
  try {
    const parsed: unknown = JSON.parse(raw ?? '[]');
    if (Array.isArray(parsed) && parsed.length) list = parsed as PendingWrite[];
  } catch {
    // Unreadable: nothing to send.
  }
  const gone = list.filter((item) => item.undone);
  cached = {
    key,
    raw,
    list,
    shown: gone.length ? list.filter((item) => !item.undone) : list,
    undone: gone.length ? gone : NONE,
  };
  return list;
}

/** False when the device does not let anything be kept. */
function write(list: PendingWrite[], key = storageKey()): boolean {
  if (!key) return false;
  try {
    if (list.length) localStorage.setItem(key, JSON.stringify(list));
    else localStorage.removeItem(key);
  } catch {
    return false;
  }
  listeners.forEach((listener) => listener());
  return true;
}

/** Only while that write is still the one that waits: a newer figure of the same day stays. */
function drop({ id, stamp }: Pick<PendingWrite, 'id' | 'stamp'>, key = storageKey()) {
  const sent = (item: PendingWrite) => item.id === id && item.stamp === stamp;
  const list = read(key);
  if (list.some(sent))
    write(
      list.filter((item) => !sent(item)),
      key,
    );
}

/** Takes back a food without a known answer: it goes from the diary now, and from the server when found. */
export const takeBack = (id: string) => {
  const list = read();
  if (list.some((item) => item.id === id))
    write(list.map((item) => (item.id === id ? { ...item, undone: true } : item)));
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
};
const shown = () => (read() === NONE ? NONE : (cached?.shown ?? NONE));
const undone = () => (read() === NONE ? NONE : (cached?.undone ?? NONE));

export const usePendingWrites = () => useSyncExternalStore(subscribe, shown, () => NONE);
/** Taken back and still to be deleted, if it got there: the server may go on giving it for a while. */
export const useUndoneWrites = () => useSyncExternalStore(subscribe, undone, () => NONE);
/** Whether there is anything to send, also what was taken back. */
export const useHasPendingWrites = () =>
  useSyncExternalStore(
    subscribe,
    () => read().length > 0,
    () => false,
  );

/** What is written under the same id goes one at a time: the last figure written is the last to arrive. */
const turns = new Map<string, Promise<unknown>>();
const turnOf = (id: string) => `${storageKey()}:${id}`;
export const isMoving = (id: string) => turns.has(turnOf(id));

/**
 * Neither at the same time as another tab, which sends what waits here too. One frozen with the turn in
 * its hands does not hold the rest for ever.
 */
function alone<T>(turn: string, job: () => Promise<T>): Promise<T> {
  if (typeof navigator.locks?.request !== 'function') return job();
  let started = false;
  const run = () => {
    started = true;
    return job();
  };
  return navigator.locks
    .request(`ascension_write:${turn}`, { signal: AbortSignal.timeout(15_000) }, run)
    .catch((error: unknown) => {
      if (started) throw error;
      return job();
    }) as Promise<T>;
}

export function inTurn<T>(id: string, job: () => Promise<T>): Promise<T> {
  const turn = turnOf(id);
  const before = turns.get(turn);
  const next = () => alone(turn, job);
  const mine: Promise<T> = (before ? before.then(next, next) : next()).finally(() => {
    if (turns.get(turn) === mine) turns.delete(turn);
  });
  turns.set(turn, mine);
  return mine;
}

/** The request never got an answer, so nobody knows whether it arrived. */
const unanswered = (error: unknown) =>
  isAxiosError(error) && !error.response && error.code !== 'ERR_CANCELED';
/** Nothing wrong with what was written: the session is over or the server cannot take it now. */
const notNow = (error: unknown) =>
  isAxiosError(error) &&
  (error.code === 'ERR_CANCELED' ||
    [401, 408, 429, 502, 503, 504].includes(error.response?.status ?? 0));

const post = ({ id, url, body }: Omit<PendingWrite, 'undone'>) =>
  // Weights and steps are one per day; a food sent twice is told apart by its key.
  url === '/nutrition/logs'
    ? api.post(url, body, { headers: { 'Idempotency-Key': id } })
    : api.post(url, body);

/** Keeps the entry here and sends it. Answers what the server said, or null if it stays until there is a network. */
export async function sendOrKeep<T>(
  url: PendingUrl,
  entry: Record<string, unknown>,
  /** Weights and steps are one a day; each food brings its own. */
  id = url === '/nutrition/logs'
    ? `food:${crypto.randomUUID()}`
    : `${url.slice(1)}:${String(entry.date)}`,
): Promise<{ data: T } | null> {
  // The account it was written in, even if another one is open by the time it fails.
  const key = storageKey();
  // The server gives the key back with the food: while its answer is unknown it is not counted twice.
  const body = url === '/nutrition/logs' ? { ...entry, clientKey: id } : entry;
  const item = { id, url, body, stamp: crypto.randomUUID() };
  const kept = write([...read(key).filter((other) => other.id !== id), item], key);
  return inTurn(id, async () => {
    // Never with the session of whoever came in meanwhile: it waits for its own.
    if (storageKey() !== key) return null;
    try {
      const { data } = await post(item);
      drop(item, key);
      return { data: data as T };
    } catch (error) {
      if (!kept || !(unanswered(error) || notNow(error))) {
        drop(item, key);
        throw error;
      }
      toast(
        unanswered(error)
          ? 'Sin conexión: se enviará cuando vuelva.'
          : 'Guardado en este dispositivo: se enviará más tarde.',
        { id: 'offline-write' },
      );
      return null;
    }
  });
}

async function removeFood(saved: unknown) {
  const id = (saved as { id?: number } | undefined)?.id;
  if (id == null) return;
  try {
    await api.delete(`/nutrition/logs/${id}`);
  } catch (error) {
    if (!isAxiosError(error) || error.response?.status !== 404) throw error;
  }
}

let running = false;

/** Sends what is waiting, oldest first, and stops at the first one that finds no network. */
export async function flushPendingWrites(queryClient: QueryClient): Promise<void> {
  if (running || !read().length || !memoryToken || memoryToken === 'offline-session') return;
  running = true;
  const revision = getWorkoutAccountRevision();
  const stale = () => revision !== getWorkoutAccountRevision();
  let sent = 0;
  let removed = 0;
  let refused = 0;
  try {
    for (const { id } of read()) {
      if (stale()) return;
      // What was tapped just now is already on its way.
      if (isMoving(id)) continue;
      const goOn = await inTurn(id, async () => {
        // As it is now: it may have been taken back or changed while the ones before were sent.
        const item = read().find((other) => other.id === id);
        if (!item) return true;
        try {
          const { data } = await post(item);
          const taken = item.undone ?? read().find((other) => other.id === id)?.undone;
          if (taken && !stale()) {
            await removeFood(data);
            removed++;
          } else sent++;
        } catch (error) {
          const status = isAxiosError(error) ? error.response?.status : undefined;
          // Only what the server read and refused is given up; anything else waits for the next try.
          if (!status || status >= 500 || [401, 403, 408, 429].includes(status)) return false;
          if (!item.undone) refused++;
        }
        if (!stale()) drop(item);
        return true;
      });
      if (!goOn) break;
    }
  } finally {
    running = false;
    // Also what was deleted: until it is read again the diary would show it.
    if ((sent || removed) && !stale()) {
      void invalidateBodyViews(queryClient);
      void invalidateDiary(queryClient);
    }
    if (sent && !stale()) {
      toast.success(sent === 1 ? 'Registro pendiente enviado' : `${sent} registros enviados`);
    }
    if (refused && !stale())
      toast.error(
        refused === 1
          ? 'Un registro pendiente no era válido y no se ha guardado.'
          : `${refused} registros pendientes no eran válidos y no se han guardado.`,
      );
  }
}

/** Writes the figures of a day: without a network they wait here; deleting one drops what was waiting. */
export const bodyWriter = {
  post: (url: '/weights' | '/steps', data: Record<string, number | string>) =>
    sendOrKeep(url, data),
  delete: (url: string) => {
    const id = url.slice(1).replace('/', ':');
    const waiting = read().find((item) => item.id === id);
    const key = storageKey();
    return inTurn(id, async () => {
      if (storageKey() !== key) return;
      try {
        await api.delete(url);
      } catch (error) {
        // Already gone, or the figure being taken back never got there.
        if (!isAxiosError(error) || error.response?.status !== 404) throw error;
      }
      if (waiting) drop(waiting, key);
    });
  },
};
