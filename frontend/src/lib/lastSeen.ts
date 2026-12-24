import { clear, createStore, del, get, set, type UseStore } from 'idb-keyval';
import type { QueryClient, QueryKey } from '@tanstack/react-query';
import { DEMO } from '../demo/mode';
import type { Checkin, ClientCheckin } from './coach/checkins';
import { savedConsents } from './consents';
import { getLocalDateString } from '../utils/dateHelper';
import { getWorkoutAccount } from './workout/accountIdentity';

/**
 * What the athlete last saw, kept on this device so the app opens on it instead of on grey blocks while
 * the server answers. Only the reads below, one record per account. Everything restored counts as out of
 * date and is asked for again; the record goes with the session (logout, expiry, another account), when
 * the health permission is withdrawn, with a new build and after a week.
 *
 * Nothing that is edited whole and sent back whole may start from here, or it would undo what was changed
 * on another device: Settings waits for the server (isFromLastVisit) and the workout templates are not kept.
 */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const SAVE_DELAY_MS = 1_500;
const WIPE_WAIT_MS = 2_000;
/** Restored entries carry this date: old enough to be asked for again at once. */
const LONG_AGO = 1;

/** Closed list, by the start of the key. Those with a date in the key are only good for that day, but the
 *  last day of the diary: with its meals food can be written down the next morning without a network. */
const KEPT: readonly QueryKey[] = [
  ['settings'],
  ['dashboard'],
  ['weights'],
  ['trackingWeeks'],
  ['coaching', 'coaches'],
  ['coaching', 'today'],
  ['coaching', 'checkin'],
  ['coaching', 'nutrition-plan'],
  ['nutrition', 'today-summary'],
  ['nutritionData'],
  ['recentWorkouts'],
];

const isCheckin = (key: QueryKey) => key[0] === 'coaching' && key[1] === 'checkin';

/** Whether what a query holds is still from the last visit, with the server yet to answer. */
export const isFromLastVisit = (dataUpdatedAt: number) => dataUpdatedAt === LONG_AGO;

const isKept = (key: QueryKey) =>
  KEPT.some((start) => start.every((part, i) => key[i] === part)) &&
  staysToday(key) &&
  // What hangs from a check-in, like the comments on its days, is not the check-in.
  (!isCheckin(key) || key.length === 3);

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isDiary = (key: QueryKey) => key[0] === 'nutritionData';
function isToday(key: QueryKey) {
  const day = key.find((part) => typeof part === 'string' && DAY.test(part));
  return !day || day === getLocalDateString();
}
const staysToday = (key: QueryKey) =>
  isToday(key) || (isDiary(key) && String(key[1]) < getLocalDateString());

/** Of the days of the diary, only the last one. */
function lastDiaryOnly(entries: Entry[]) {
  const last = entries.reduce(
    (d, { key }) => (isDiary(key) && String(key[1]) > d ? String(key[1]) : d),
    '',
  );
  return entries.filter(({ key }) => !isDiary(key) || key[1] === last);
}

/** In the place of a text: it takes its line on the screen and says nothing. */
const NO_WORDS = '\u00a0';

/** That there is an answer is kept; what was written on either side is not. */
function withoutWords(data: ClientCheckin): ClientCheckin {
  const silent = (checkin: Checkin): Checkin => ({
    ...checkin,
    answers: [],
    notes: null,
    updates: undefined,
    coachReply: checkin.coachReply ? NO_WORDS : checkin.coachReply,
  });
  return {
    ...data,
    comments: data.comments?.map((comment) => ({ ...comment, text: NO_WORDS })),
    current: data.current && silent(data.current),
    previous: data.previous && silent(data.previous),
  };
}

interface Entry {
  key: QueryKey;
  data: unknown;
  at: number;
}
interface Saved {
  build: string;
  entries: Entry[];
}

/** The athlete's own screens, the only ones drawn on what is kept here. */
export const opensOnLastSeen = (pathname: string) =>
  /^\/(dashboard|nutrition|workout|tracking(\/.*)?)?$/.test(pathname);

/** The entry script's name carries the hash of the build: data of another shape is never read. */
const build = () =>
  document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src ?? '';

let store: UseStore | undefined;
const db = () => (store ??= createStore('ascension-last-seen', 'accounts'));
const accountKey = (email: string) => email.trim().toLowerCase();

/** Goes up with every wipe, so a save already on its way does not bring the record back. */
let epoch = 0;
let timer: number | undefined;
let writing: Promise<unknown> = Promise.resolve();
const seenAt = new Map<string, number>();
const checkins = new Map<string, ClientCheckin>();

/** The check-in of the last visit, for the row of Home only: a form must never start from it. */
export const lastSeenCheckin = (linkId: string) => checkins.get(linkId);

const isGood = ({ key, data, at }: Entry) =>
  isKept(key) && data !== null && Date.now() - at < MAX_AGE_MS;

const isReadable = (saved: Saved) => saved.build === build() && Array.isArray(saved.entries);

/** One after another, and none of those asked for before a wipe. */
function write(change: () => Promise<unknown>): void {
  const started = epoch;
  writing = writing.then(() => (started === epoch ? change() : undefined)).catch(() => undefined);
}

/** What a screen is mostly made of: without it there is nothing to open on. */
const mainRead = (pathname: string) => {
  if (pathname === '/nutrition') return 'nutritionData';
  if (pathname === '/workout') return 'recentWorkouts';
  return pathname.startsWith('/tracking') ? 'trackingWeeks' : 'dashboard';
};

/** Puts back what this account last saw. True when the screen being opened can be drawn with it. */
export async function restoreLastSeen(queryClient: QueryClient, email: string): Promise<boolean> {
  if (DEMO || savedConsents()?.consents.HEALTH_DATA?.granted === false) return false;
  const started = epoch;
  try {
    const saved = await get<Saved>(accountKey(email), db());
    if (!saved || started !== epoch) return false;
    const fresh = isReadable(saved) ? saved.entries.filter(isGood) : [];
    if (!fresh.length) {
      write(() => del(accountKey(email), db()));
      return false;
    }
    for (const { key, data, at } of fresh) {
      if (isCheckin(key)) {
        checkins.set(String(key[2]), data as ClientCheckin);
        continue;
      }
      if (queryClient.getQueryData(key) !== undefined) continue;
      queryClient.setQueryData(key, data, { updatedAt: LONG_AGO });
      seenAt.set(JSON.stringify(key), at);
    }
    const main = mainRead(window.location.pathname);
    return ['settings', main].every((start) =>
      fresh.some(({ key }) => key[0] === start && isToday(key)),
    );
  } catch {
    return false; // Storage blocked: the app opens as always.
  }
}

/** Keeps the record up to date while the app is used. */
export function watchLastSeen(queryClient: QueryClient): () => void {
  if (DEMO) return () => {};
  const save = () => {
    window.clearTimeout(timer);
    timer = undefined;
    const email = getWorkoutAccount();
    if (!email || savedConsents()?.consents.HEALTH_DATA?.granted === false) return;
    // A coach opens on their own screens, and not on an athlete's Home.
    if (queryClient.getQueryData<{ coach?: boolean }>(['coach', 'profile'])?.coach)
      return write(() => del(accountKey(email), db()));
    const now = queryClient
      .getQueryCache()
      .getAll()
      .filter((q) => q.state.data !== undefined && isKept(q.queryKey))
      .map(({ queryKey, state }): Entry => ({
        key: queryKey,
        data: isCheckin(queryKey) ? withoutWords(state.data as ClientCheckin) : state.data,
        at:
          state.dataUpdatedAt === LONG_AGO
            ? (seenAt.get(JSON.stringify(queryKey)) ?? 0)
            : state.dataUpdatedAt,
      }));
    if (!now.length) return;
    write(async () => {
      const before = await get<Saved>(accountKey(email), db());
      // The cache lets go of what has been off screen for a while; here it stays until it is replaced.
      const entries = new Map<string, Entry>();
      for (const entry of [...(before && isReadable(before) ? before.entries : []), ...now])
        entries.set(JSON.stringify(entry.key), entry);
      await set(
        accountKey(email),
        {
          build: build(),
          entries: lastDiaryOnly([...entries.values()].filter(isGood)),
        } satisfies Saved,
        db(),
      );
    });
  };
  const stop = queryClient.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated' || event.action.type !== 'success') return;
    if (timer !== undefined || !isKept(event.query.queryKey)) return;
    if (event.query.state.dataUpdatedAt === LONG_AGO) return;
    timer = window.setTimeout(save, SAVE_DELAY_MS);
  });
  const onHide = () => {
    if (document.visibilityState === 'hidden' && timer !== undefined) save();
  };
  document.addEventListener('visibilitychange', onHide);
  return () => {
    stop();
    window.clearTimeout(timer);
    timer = undefined;
    document.removeEventListener('visibilitychange', onHide);
  };
}

/** Forgets every account's record on this device. */
export function forgetLastSeen(): Promise<void> {
  epoch++;
  window.clearTimeout(timer);
  timer = undefined;
  seenAt.clear();
  checkins.clear();
  if (DEMO) return Promise.resolve();
  // After the save on its way, or that one would land on the emptied store.
  const wiped = writing.then(() => clear(db())).catch(() => undefined);
  writing = wiped;
  // Storage that never answers must not keep anyone from leaving: the record is per account anyway.
  return Promise.race([wiped, new Promise<void>((next) => setTimeout(next, WIPE_WAIT_MS))]);
}
