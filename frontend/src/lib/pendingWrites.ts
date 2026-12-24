import { useSyncExternalStore } from 'react';
import { CanceledError, isAxiosError } from 'axios';
import type { QueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api, { memoryToken } from '../api/client';
import { getWorkoutAccount, getWorkoutAccountRevision } from './workout/accountIdentity';
import { PENDING_NOTICE } from './undoNotice';
import { foodAdded, foodConfirmed, invalidateDiary } from './nutrition/invalidateDiary';
import type { FoodLog } from '../types/api';
import { belongsToMeal } from '../utils/mealGroups';
import { bodyConfirmed, invalidateBodyViews } from './queries';

/**
 * Weights, steps and food written down, changed or deleted: they are kept on this device, one list per
 * account, from the tap until the server answers, so that closing the app or losing coverage does not lose
 * them. A finished workout has its own queue (`workout/outbox`).
 */
type NewUrl = '/weights' | '/steps' | '/nutrition/logs';
type PendingUrl = NewUrl | `${NewUrl}/${string}`;
export interface PendingWrite {
  /** The same entry again replaces the one waiting: one weight a day, one change per food. */
  id: string;
  /** Without it, something new. */
  method?: 'put' | 'delete';
  url: PendingUrl;
  body: Record<string, unknown>;
  /** Which time it was written: the same figure again is another write. */
  stamp?: string;
  /** When, by the clock of this device. */
  at?: number;
  /** A food taken back before knowing whether it arrived: it is found by its key and deleted. */
  undone?: true;
  /** That deletion has set off: whatever its answer, the food is no longer sure to be there. */
  erasing?: true;
  /**
   * How a new food was corrected while it waited. Apart from `body`: it may have got there without an
   * answer, and the server refuses another body under the same key. It follows the food as a change.
   */
  change?: Record<string, unknown>;
  /**
   * Copied into a day that could not be read: it only goes if its meal has none by that name. These, the
   * ones copied with it, do not count.
   */
  unlessThere?: string[];
  /** When it was corrected: later than `at`, which is when it was written down. */
  changedAt?: number;
}

export const PENDING_WRITES = 'ascension_pending_writes:';
const NONE: PendingWrite[] = [];
const listeners = new Set<() => void>();
/** What the device did not let be kept: it goes on being shown and sent while the page is open. */
const onlyHere = new Map<string | null, PendingWrite[]>();
let cached: { key: string; raw: string | null; list: PendingWrite[] } | null = null;

const storageKey = () => {
  const account = getWorkoutAccount();
  return account ? PENDING_WRITES + encodeURIComponent(account.trim().toLowerCase()) : null;
};

function onDisk(key: string): PendingWrite[] {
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
const read = (key = storageKey()) => onlyHere.get(key) ?? (key ? onDisk(key) : NONE);

function keep(list: PendingWrite[], key: string | null): boolean {
  if (!key) return false;
  try {
    if (list.length) localStorage.setItem(key, JSON.stringify(list));
    else localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

/** False when the device does not let it be kept: then it only lasts as long as the page. */
function write(list: PendingWrite[], key = storageKey()): boolean {
  const kept = keep(list, key);
  if (kept || !list.length) onlyHere.delete(key);
  else {
    onlyHere.set(key, list);
    // What stays on the device must not send an older version of what has just changed.
    if (key) {
      const now = new Set(list.map((item) => JSON.stringify(item)));
      keep(
        onDisk(key).filter((item) => now.has(JSON.stringify(item))),
        key,
      );
    }
  }
  listeners.forEach((listener) => listener());
  return kept;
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

/** The food taken back is wanted after all: it goes on waiting. False when it is too late, and it has to be written down again. */
export const bringBack = (id: string) => {
  const list = read();
  if (!list.some((item) => item.id === id && !item.erasing)) return false;
  write(list.map((item) => (item.id === id ? { ...item, undone: undefined } : item)));
  return true;
};

/** Corrects a food that still waits. False when it no longer does. */
export const correct = (id: string, change: Record<string, unknown>) => {
  const list = read();
  if (!list.some((item) => item.id === id && !item.undone)) return false;
  const stamp = crypto.randomUUID();
  const changedAt = Date.now();
  write(list.map((item) => (item.id === id ? { ...item, change, changedAt, stamp } : item)));
  return true;
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
};
/** The same answer while the list is the same, as React asks for. */
const view = <T>(pick: (list: PendingWrite[]) => T) => {
  let from: PendingWrite[] | undefined;
  let last: T;
  return () => {
    const list = read();
    if (list !== from) {
      from = list;
      last = pick(list);
    }
    return last;
  };
};
const shown = view((list) =>
  list.some((item) => item.undone) ? list.filter((item) => !item.undone) : list,
);
const none = () => NONE;

/** All that waits right now, outside of a component. */
export const pendingNow = () => read();
export const usePendingWrites = () => useSyncExternalStore(subscribe, shown, none);
/** Also the foods taken back: the server may go on giving them for a while. */
export const useAllPendingWrites = () => useSyncExternalStore(subscribe, () => read(), none);
/** Whether there is anything to send, also what was taken back. */
export const hasPendingWrites = () => read().length > 0;
export const useHasPendingWrites = () =>
  useSyncExternalStore(subscribe, hasPendingWrites, () => false);

/** Another tab got something to the server: what this one has read is old. */
export const sentElsewhere = ({ key, oldValue, newValue }: StorageEvent) => {
  if (key === null || key !== storageKey()) return false;
  const count = (raw: string | null) => {
    try {
      const list: unknown = JSON.parse(raw ?? '[]');
      return Array.isArray(list) ? list.length : 0;
    } catch {
      return 0;
    }
  };
  return count(newValue) < count(oldValue);
};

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
  // Not `AbortSignal.timeout`: Safari 15.4 has the locks without it.
  const waited = new AbortController();
  const timer = setTimeout(() => waited.abort(), 15_000);
  const run = () => {
    started = true;
    clearTimeout(timer);
    return job();
  };
  return navigator.locks
    .request(`ascension_write:${turn}`, { signal: waited.signal }, run)
    .catch((error: unknown) => {
      if (started) throw error;
      return job();
    }) as Promise<T>;
}

function inTurn<T>(id: string, job: () => Promise<T>): Promise<T> {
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
const notNow = (error: unknown) => {
  if (!isAxiosError<{ error?: string }>(error)) return false;
  if (error.code === 'ERR_CANCELED') return true;
  const { status = 0, data } = error.response ?? {};
  return (
    status >= 500 ||
    [401, 408, 429].includes(status) ||
    // The first try, whose answer was lost, has not finished yet.
    (status === 409 && !!data?.error?.includes('in progress'))
  );
};
/** Something is missing in the account, such as a consent: said when writing it down; what already waited stays. */
const notAllowed = (error: unknown) => isAxiosError(error) && error.response?.status === 403;
/** Nor would the next ones get through; any other failure is of that entry alone. */
export const nothingGoes = (error: unknown) =>
  isAxiosError(error) &&
  (!error.response || [401, 408, 429, 502, 503, 504].includes(error.response.status));

async function erase(url: string): Promise<{ data?: unknown }> {
  try {
    await api.delete(url);
  } catch (error) {
    // Already gone, or what is being taken back never got there.
    if (!isAxiosError(error) || error.response?.status !== 404) throw error;
  }
  return {};
}

/**
 * What has waited says for how long, so that it does not replace what was written later on another device.
 * Not at what time: this clock may be wrong. A minute less than it was: the one before it from this same
 * device may have been still on its way, and has to stay before.
 */
const MARGIN_SECONDS = 60;
/**
 * When the last try under each id ended: with the phone locked half way, long after it was written. Only
 * what comes behind another one goes after it (`before`); repeated, a write is as old as it was.
 */
const ended = new Map<string, { stamp?: string; at: number; before: number }>();
/** By its turn, taken when it left: by the end another account may be open. */
const tried = (turn: string, stamp?: string) => {
  const last = ended.get(turn);
  const before = last?.stamp === stamp ? last?.before : last?.at;
  ended.set(turn, { stamp, at: Date.now(), before: before ?? 0 });
};
const late = (url: string, id: string, at?: number, stamp?: string) => {
  const last = ended.get(turnOf(id));
  const since = Math.max(at ?? Infinity, (last?.stamp === stamp ? last?.before : last?.at) ?? 0);
  const seconds = Math.floor((Date.now() - since) / 1000) - MARGIN_SECONDS;
  return seconds > 0 ? `${url}?ago=${seconds}` : url;
};

function request({
  id,
  method,
  url: path,
  body,
  at,
  stamp,
}: PendingWrite): Promise<{ data?: unknown }> {
  const url = path === '/nutrition/logs' ? path : late(path, id, at, stamp);
  if (method === 'delete') return erase(url);
  if (method === 'put') return api.put(url, body);
  // Weights and steps are one per day; a food sent twice is told apart by its key.
  return url === '/nutrition/logs'
    ? api.post(url, body, { headers: { 'Idempotency-Key': id } })
    : api.post(url, body);
}

/** The changes and the deletion of a food are one after another, and only the last one waits. */
export const changeKey = (id: number | string) => `food-log:${id}`;

/** Whether what was copied is already in its meal, put there by something else. */
async function alreadyThere({ id, body, unlessThere = [] }: PendingWrite) {
  const { data } = await api.get<FoodLog[]>(`/nutrition/logs?date=${String(body.date)}`);
  const { product, mealKey, mealIndex } = body as unknown as FoodLog;
  // This one got there, and its answer was lost.
  if (data.some(({ clientKey }) => clientKey === id)) return false;
  const name = (text?: string) => text?.trim().toLowerCase();
  return data.some(
    (log) =>
      !unlessThere.includes(log.clientKey ?? '') &&
      belongsToMeal(log, { name: '', mealKey: mealKey ?? undefined }, mealIndex) &&
      name(log.product) === name(product),
  );
}

/**
 * Sends it, and if it is a food that was corrected or taken back meanwhile, here or in another tab,
 * changes or deletes it. `done` is the entry as it was when all of it had arrived.
 */
async function deliver(item: PendingWrite, key: string | null) {
  const itsTurn = turnOf(item.id);
  // Corrected here meanwhile, it is wanted whatever there is.
  if (item.unlessThere && !item.change && (await alreadyThere(item)))
    return { data: undefined, taken: true, done: item };
  let { data } = await request(item).finally(() => tried(itsTurn, item.stamp));
  const now = () => read(key).find((other) => other.id === item.id);
  const food = item.method ? undefined : (data as FoodLog | undefined)?.id;
  let taken = !!now()?.undone;
  let done = item;
  if (food == null) return { data, taken, done };

  const url = `/nutrition/logs/${food}`;
  const turn = changeKey(food);
  // With the session of someone else it would not be found: it waits for its own.
  const mine = () => {
    if (storageKey() !== key) throw new CanceledError();
  };
  let changed: string | undefined;
  const change = async () => {
    mine();
    const latest = now();
    if (!latest?.change || latest.undone) return;
    const changeTurn = turnOf(turn);
    try {
      // The food may be there from before, and changed since on another device.
      const answer = await api.put(late(url, turn, latest.changedAt, latest.stamp), {
        ...(data as FoodLog),
        ...latest.change,
      });
      data = answer.data ?? data;
    } catch (error) {
      // Deleted meanwhile from another device: there is nothing left to correct.
      if (!isAxiosError(error) || error.response?.status !== 404) throw error;
      data = undefined;
    } finally {
      tried(changeTurn, latest.stamp);
    }
    changed = latest.stamp;
    done = latest;
  };
  // Corrected again while the change was on its way: the last one is the one that stays. In the turn of
  // the changes made from the diary, where the food may be already.
  for (let next = now(); next?.change && !next.undone && next.stamp !== changed; next = now())
    await inTurn(turn, change);

  taken = !!now()?.undone;
  if (taken) {
    mine();
    write(
      read(key).map((other) => (other.id === item.id ? { ...other, erasing: true } : other)),
      key,
    );
    await erase(url);
  }
  return { data, taken, done };
}

interface HowToSend {
  method?: PendingWrite['method'];
  unlessThere?: PendingWrite['unlessThere'];
  /** With the server's answer, before it stops counting as written here. */
  confirmed?: (data: unknown) => unknown;
}

/** Keeps the entry here and sends it. Answers what the server said, or null if it stays until there is a network. */
export async function sendOrKeep<T>(
  url: PendingUrl,
  entry: Record<string, unknown>,
  /** Weights and steps are one a day; each food brings its own. */
  id = url === '/nutrition/logs'
    ? `food:${crypto.randomUUID()}`
    : `${url.split('/')[1]}:${String(entry.date)}`,
  { method, unlessThere, confirmed }: HowToSend = {},
): Promise<{ data: T } | null> {
  // The account it was written in, even if another one is open by the time it fails.
  const key = storageKey();
  // The server gives the key back with the food: while its answer is unknown it is not counted twice.
  const body = url === '/nutrition/logs' ? { ...entry, clientKey: id } : entry;
  const item: PendingWrite = {
    id,
    method,
    url,
    body,
    unlessThere,
    stamp: crypto.randomUUID(),
    at: Date.now(),
  };
  const kept = write([...read(key).filter((other) => other.id !== id), item], key);
  return inTurn(id, async () => {
    // Never with the session of whoever came in meanwhile: it waits for its own.
    if (storageKey() !== key) return null;
    try {
      const { data, taken, done } = await deliver(item, key);
      if (storageKey() === key && !taken) await confirmed?.(data);
      drop(done, key);
      return { data: (taken ? undefined : data) as T };
    } catch (error) {
      if (!kept || !(unanswered(error) || notNow(error))) {
        drop(item, key);
        throw error;
      }
      toast(
        unanswered(error)
          ? 'Sin conexión: se enviará cuando vuelva.'
          : 'Guardado en este dispositivo: se enviará más tarde.',
        { id: PENDING_NOTICE },
      );
      return null;
    }
  });
}

/** The account is gone: nobody is left to send it for. */
export const forgetPendingWrites = () => void write([]);

/** A food already known by what the server saved: what was still waiting to be sent of it no longer matters. */
export const forget = (id: string) => {
  const list = read();
  if (list.some((item) => item.id === id)) write(list.filter((item) => item.id !== id));
};

/** Leaves in sight what has just arrived, before it stops waiting: the next read may take long, or fail. */
function showSent(queryClient: QueryClient, { url, method, body }: PendingWrite, data: unknown) {
  if (url.startsWith('/nutrition/')) {
    const food = body as unknown as FoodLog;
    if (method) {
      // With what the server answers: a newer change from another device stays.
      const now = (data as FoodLog | undefined)?.id != null ? (data as FoodLog) : food;
      return foodConfirmed(queryClient, food, method === 'delete' ? null : now);
    }
    if (data) foodAdded(queryClient, data as FoodLog);
    return;
  }
  const metric = url.startsWith('/weights') ? 'weight' : 'steps';
  const answered = (data as Partial<Record<string, unknown>> | undefined)?.[metric];
  const value = method === 'delete' ? null : Number(answered ?? body[metric]);
  return bodyConfirmed(queryClient, metric, String(body.date), value);
}

export const readAll = (queryClient: QueryClient) => {
  void invalidateBodyViews(queryClient);
  void invalidateDiary(queryClient);
};

let running = false;

/** Sends what is waiting, oldest first, and stops when nothing gets through. */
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
        let item = read().find((other) => other.id === id);
        if (!item) return true;
        try {
          const { data, taken, done } = await deliver(item, storageKey());
          item = done;
          if (taken || item.method === 'delete') removed++;
          else sent++;
          if (!taken && !stale()) await showSent(queryClient, item, data);
        } catch (error) {
          // Only what the server read and refused is given up; anything else waits for the next try.
          const answered = isAxiosError(error) && !!error.response;
          if (!answered || notNow(error) || notAllowed(error)) return !nothingGoes(error);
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
    // And what was refused: of a corrected food, the first version is there.
    if ((sent || removed || refused) && !stale()) readAll(queryClient);
    if (sent && !stale()) {
      toast.success(sent === 1 ? 'Registro pendiente enviado' : `${sent} registros enviados`, {
        id: PENDING_NOTICE,
      });
    }
    if (refused && !stale())
      toast.error(
        refused === 1
          ? 'Un registro pendiente no era válido y no se ha guardado.'
          : `${refused} registros pendientes no eran válidos y no se han guardado.`,
      );
  }
}

/** Writes or deletes the figures of a day: without a network they wait here. */
export const bodyWriter = {
  post: (
    url: '/weights' | '/steps',
    data: Record<string, number | string>,
    confirmed?: () => unknown,
  ) => sendOrKeep(url, data, undefined, { confirmed }),
  delete: (url: '/weights' | '/steps', date: string, confirmed?: () => unknown) =>
    sendOrKeep(`${url}/${date}`, { date }, undefined, { method: 'delete', confirmed }),
};
