import { useSyncExternalStore } from 'react';
import { isAxiosError } from 'axios';
import type { QueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api, { memoryToken } from '../api/client';
import { getWorkoutAccount, getWorkoutAccountRevision } from './workout/accountIdentity';
import { invalidateDiary } from './nutrition/invalidateDiary';
import { invalidateBodyViews } from './queries';

/**
 * Weights, steps and food written down without coverage: they wait on this device, one list per account,
 * and leave when the network is back. A finished workout has its own queue (`workout/outbox`).
 */
type PendingUrl = '/weights' | '/steps' | '/nutrition/logs';
export interface PendingWrite {
  /** The same entry again replaces the one waiting: one weight a day. */
  id: string;
  url: PendingUrl;
  body: Record<string, unknown>;
}

const PREFIX = 'ascension_pending_writes:';
const NONE: PendingWrite[] = [];
const listeners = new Set<() => void>();
let cached: { key: string; raw: string | null; list: PendingWrite[] } | null = null;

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
  cached = { key, raw, list };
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

export const dropPending = (id: string) => {
  const list = read();
  if (list.some((item) => item.id === id)) write(list.filter((item) => item.id !== id));
};

export const usePendingWrites = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      window.addEventListener('storage', listener);
      return () => {
        listeners.delete(listener);
        window.removeEventListener('storage', listener);
      };
    },
    () => read(),
    () => NONE,
  );

/** The request never got an answer, so nobody knows whether it arrived. */
const unanswered = (error: unknown) =>
  isAxiosError(error) && !error.response && error.code !== 'ERR_CANCELED';

const post = ({ id, url, body }: PendingWrite) =>
  // Weights and steps are one per day; a food sent twice is told apart by its key.
  url === '/nutrition/logs'
    ? api.post(url, body, { headers: { 'Idempotency-Key': id } })
    : api.post(url, body);

/** Saves the entry, or keeps it here until there is a network. Answers what the server said, or null if kept. */
export async function sendOrKeep<T>(
  url: PendingUrl,
  body: Record<string, unknown>,
  /** Weights and steps are one a day; each food brings its own. */
  id = url === '/nutrition/logs'
    ? `food:${crypto.randomUUID()}`
    : `${url.slice(1)}:${String(body.date)}`,
): Promise<{ data: T } | null> {
  // The account it was written in, even if another one is open by the time it fails.
  const key = storageKey();
  const item = { id, url, body };
  try {
    const { data } = await post(item);
    dropPending(id);
    return { data: data as T };
  } catch (error) {
    if (!unanswered(error) || !write([...read(key).filter((other) => other.id !== id), item], key))
      throw error;
    toast('Sin conexión: se enviará cuando vuelva.', { id: 'offline-write' });
    return null;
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
  let refused = 0;
  try {
    for (const item of read()) {
      try {
        await post(item);
        sent++;
      } catch (error) {
        const status = isAxiosError(error) ? error.response?.status : undefined;
        // Only what the server read and refused is given up; anything else waits for the next try.
        if (!status || status >= 500 || [401, 403, 408, 429].includes(status)) break;
        refused++;
      }
      if (stale()) return;
      dropPending(item.id);
    }
  } finally {
    running = false;
    if (sent && !stale()) {
      void invalidateBodyViews(queryClient);
      void invalidateDiary(queryClient);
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
  delete: async (url: string) => {
    await api.delete(url);
    dropPending(url.slice(1).replace('/', ':'));
  },
};
