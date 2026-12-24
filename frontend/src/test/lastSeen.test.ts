import { QueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const disk = vi.hoisted(() => new Map<string, unknown>());
vi.mock('idb-keyval', () => ({
  createStore: () => 'store',
  get: async (key: string) => structuredClone(disk.get(key)),
  set: async (key: string, value: unknown) => void disk.set(key, structuredClone(value)),
  del: async (key: string) => void disk.delete(key),
  clear: async () => disk.clear(),
}));
const account = vi.hoisted(() => ({ email: 'ana@example.com' as string | null }));
vi.mock('../lib/workout/accountIdentity', () => ({ getWorkoutAccount: () => account.email }));
const health = vi.hoisted(() => ({ granted: true }));
vi.mock('../lib/consents', () => ({
  savedConsents: () => ({ version: '1', consents: { HEALTH_DATA: health } }),
}));

import {
  forgetLastSeen,
  lastSeenCheckin,
  opensOnLastSeen,
  restoreLastSeen,
  watchLastSeen,
} from '../lib/lastSeen';

import { latestDiaryDay } from '../lib/queries';

const DAY = 24 * 60 * 60 * 1000;
let stop = () => {};
/** A session that reads its things and leaves them kept. */
async function visit(extra?: (client: QueryClient) => void) {
  const client = new QueryClient();
  stop = watchLastSeen(client);
  client.setQueryData(['settings'], { goalWeight: 70 });
  client.setQueryData(['dashboard'], { currentWeight: 72 });
  extra?.(client);
  await vi.advanceTimersByTimeAsync(2_000);
  stop();
}
const open = async (email = 'ana@example.com') => {
  const client = new QueryClient();
  return { client, ready: await restoreLastSeen(client, email) };
};

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-23T10:00:00') });
  account.email = 'ana@example.com';
  health.granted = true;
});
afterEach(async () => {
  stop();
  await forgetLastSeen();
  vi.useRealTimers();
});

describe('what the athlete last saw', () => {
  it('of the days of the diary keeps the last one, for a morning without a network', async () => {
    await visit((client) => {
      for (const day of ['2026-12-20', '2026-12-23', '2026-12-24'])
        client.setQueryData(['nutritionData', day], { day });
    });
    vi.setSystemTime(new Date('2026-12-24T08:00:00'));
    const { client } = await open();
    expect(latestDiaryDay(client)).toEqual({ day: '2026-12-23' });
    expect(client.getQueryData(['nutritionData', '2026-12-20'])).toBeUndefined();
  });

  it('comes back on the next visit, already out of date so it is asked for again', async () => {
    await visit();
    const { client, ready } = await open();
    expect(ready).toBe(true);
    expect(client.getQueryData(['settings'])).toEqual({ goalWeight: 70 });
    expect(client.getQueryState(['settings'])!.dataUpdatedAt).toBeLessThan(Date.now() - DAY);
  });

  it('never keeps what is not on the list', async () => {
    await visit((client) => {
      client.setQueryData(['account', 'email'], { email: 'ana@example.com' });
      client.setQueryData(['coach', 'clients'], [{ linkId: 'l1' }]);
    });
    expect(JSON.stringify([...disk])).not.toMatch(/account|clients/);
  });

  it('keeps that the coach answered, not the words, and only for the row of Home', async () => {
    await visit((client) =>
      client.setQueryData(['coaching', 'checkin', 'l1'], {
        linkId: 'l1',
        current: {
          answers: [{ question: 'q', answer: 'secreto' }],
          notes: 'n',
          coachReply: 'hola',
        },
      }),
    );
    expect(JSON.stringify([...disk])).not.toMatch(/secreto|hola/);
    const { client } = await open();
    expect(client.getQueryData(['coaching', 'checkin', 'l1'])).toBeUndefined();
    expect(lastSeenCheckin('l1')?.current?.coachReply).toBe('\u00a0');
  });

  it('does not keep the comments on the days nor take them for the check-in', async () => {
    const today = format(new Date(), 'yyyy-MM-dd');
    await visit((client) =>
      client.setQueryData(
        ['coaching', 'checkin', 'l2', 'day-comments', today],
        [{ text: 'secreto' }],
      ),
    );
    expect(JSON.stringify([...disk])).not.toMatch(/secreto/);
    await open();
    expect(lastSeenCheckin('l2')).toBeUndefined();
  });

  it('does not show the day before as today', async () => {
    await visit((client) => client.setQueryData(['coaching', 'today', '2026-12-23'], ['plan']));
    vi.setSystemTime(new Date('2026-12-24T08:00:00'));
    const { client, ready } = await open();
    expect(ready).toBe(true);
    expect(client.getQueryData(['coaching', 'today', '2026-12-23'])).toBeUndefined();
  });

  it('is gone after a week, however many times it was opened without a network', async () => {
    await visit();
    for (let day = 0; day < 4; day++) {
      vi.setSystemTime(Date.now() + 2 * DAY);
      const client = new QueryClient();
      stop = watchLastSeen(client);
      await restoreLastSeen(client, 'ana@example.com');
      client.setQueryData(['recentWorkouts'], []);
      await vi.advanceTimersByTimeAsync(2_000);
      stop();
    }
    expect((await open()).ready).toBe(false);
  });

  it('keeps what the cache has already let go of', async () => {
    await visit();
    const later = new QueryClient();
    stop = watchLastSeen(later);
    later.setQueryData(['weights'], [1]);
    await vi.advanceTimersByTimeAsync(2_000);
    stop();
    const { client, ready } = await open();
    expect(ready).toBe(true);
    expect(client.getQueryData(['weights'])).toEqual([1]);
  });

  it('does not keep that there are no settings: the welcome is not shown again from here', async () => {
    await visit((client) => client.setQueryData(['settings'], null));
    const { client, ready } = await open();
    expect(ready).toBe(false);
    expect(client.getQueryData(['settings'])).toBeUndefined();
  });

  it('keeps nothing of a coach, who does not open on Home', async () => {
    await visit();
    await visit((client) => client.setQueryData(['coach', 'profile'], { coach: true }));
    expect(disk.size).toBe(0);
  });

  it('leaves the disk when it is too old', async () => {
    await visit();
    vi.setSystemTime(Date.now() + 8 * DAY);
    await open();
    await vi.advanceTimersByTimeAsync(0);
    expect(disk.size).toBe(0);
  });

  it('opens a screen on its own data, whether or not Home was ever seen', async () => {
    await visit((client) => {
      client.removeQueries({ queryKey: ['dashboard'] });
      client.setQueryData(['nutritionData', '2026-12-23'], { logs: [] });
    });
    expect((await open()).ready).toBe(false);
    window.history.pushState(null, '', '/nutrition');
    expect((await open()).ready).toBe(true);
    window.history.pushState(null, '', '/');
  });

  it('is not given to another account', async () => {
    await visit();
    expect((await open('bea@example.com')).ready).toBe(false);
  });

  it('is wiped with the session, and a save on its way does not bring it back', async () => {
    const client = new QueryClient();
    stop = watchLastSeen(client);
    client.setQueryData(['settings'], { goalWeight: 70 });
    await forgetLastSeen();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(disk.size).toBe(0);
  });

  it('starts again from a damaged record', async () => {
    await visit();
    const [key, saved] = [...disk][0];
    disk.set(key, { ...(saved as object), entries: 'x' });
    expect((await open()).ready).toBe(false);
    await visit();
    expect((await open()).ready).toBe(true);
  });

  it('is neither kept nor read without the health permission', async () => {
    await visit();
    health.granted = false;
    expect((await open()).ready).toBe(false);
    disk.clear();
    await visit();
    expect(disk.size).toBe(0);
  });

  it('only opens the screens of the athlete', () => {
    expect(['/', '/dashboard', '/nutrition', '/tracking/peso'].every(opensOnLastSeen)).toBe(true);
    expect(['/settings', '/entrenador', '/checkin/l1', '/login'].some(opensOnLastSeen)).toBe(false);
  });
});
