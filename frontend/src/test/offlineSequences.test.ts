import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { InternalAxiosRequestConfig } from 'axios';
import { AxiosError, AxiosHeaders } from 'axios';
import { QueryClient } from '@tanstack/react-query';
import type { FoodLog } from '../types/api';
import type { CompletedWorkout, Exercise } from '../lib/workout/types';

/**
 * Real queues and real HTTP client against a server in memory, with the network failing at any point, the
 * app closed half way, two tabs, two accounts and another device. Whatever the order, in the end each
 * thing has arrived once, as it was left, in its own account, and until then it is on this device.
 */
const disk = new Map<string, string>();
vi.mock('idb-keyval', () => ({
  get: async (key: string) => disk.get(key),
  set: async (key: string, value: string) => void disk.set(key, value),
  del: async (key: string) => void disk.delete(key),
}));
vi.mock('../lib/workout/notifications', () => ({
  scheduleServerRestTimer: vi.fn(),
  cancelServerRestTimer: vi.fn(),
  dismissRestNotifications: vi.fn(),
}));

const DAYS = ['2026-12-23', '2026-12-24'];
const ACCOUNTS = ['leo@test', 'mia@test'];
const NOT_NOW = ['before', 'after', '500', '503', '429', '401', 'page', 'page404'] as const;
type Fault = 'ok' | (typeof NOT_NOW)[number];

const tokenOf = (email: string) => {
  const part = (value: unknown) => btoa(JSON.stringify(value));
  return `${part({ alg: 'none' })}.${part({ sub: email, email, exp: 4e9, n: Math.random() })}.x`;
};
const emailOf = (config: InternalAxiosRequestConfig) =>
  (JSON.parse(atob(String(config.headers.Authorization).split('.')[1])) as { email: string }).email;

interface Row<T> {
  value: T;
  writtenAt: number;
}
class Account {
  answers = new Map<string, { body: string; data: unknown }>();
  foods = new Map<number, Row<FoodLog>>();
  weights = new Map<string, Row<number>>();
  workouts = new Map<string, CompletedWorkout>();
  exercises: Exercise[] = [];
}
class Server {
  accounts = new Map(ACCOUNTS.map((email) => [email, new Account()]));
  ids = 0;
  /** When the request left: on its way it takes seconds, though here it is held for longer. */
  now = 0;

  handle(config: InternalAxiosRequestConfig): [number, unknown] {
    const [path, query = ''] = config.url!.split('?');
    const account = this.accounts.get(emailOf(config))!;
    const raw = String(config.data ?? '');
    const key = config.headers.get('Idempotency-Key');
    if (typeof key !== 'string') return this.run(account, config.method!, path, query, raw);
    const known = account.answers.get(key);
    if (known) return known.body === raw ? [200, known.data] : [409, { error: 'key reused' }];
    const [status, data] = this.run(account, config.method!, path, query, raw);
    if (status < 400) account.answers.set(key, { body: raw, data });
    return [status, data];
  }

  private run(
    account: Account,
    method: string,
    path: string,
    query: string,
    raw: string,
  ): [number, unknown] {
    const body = raw ? JSON.parse(raw) : {};
    const writtenAt =
      this.now - Math.max(0, Number(new URLSearchParams(query).get('ago') ?? 0)) * 1000;
    if (body.product === 'inválido') return [400, { error: 'No válido' }];
    if (body.name === 'atascado') return [500, { error: 'Fallo' }];
    if (path === '/workouts/custom-exercises') {
      if (method === 'get') return [200, account.exercises];
      const made = { ...body, id: `server-${++this.ids}` };
      account.exercises.push(made);
      return [200, made];
    }
    if (path === '/workouts') {
      account.workouts.set(body.clientSessionId, body);
      return [200, { ...body, id: `w-${body.clientSessionId}` }];
    }
    if (path === '/weights') {
      const was = account.weights.get(body.date);
      if (was && was.writtenAt > writtenAt) return [200, { date: body.date, weight: was.value }];
      account.weights.set(body.date, { value: body.weight, writtenAt });
      return [200, body];
    }
    if (path === '/nutrition/logs') {
      const food = { ...body, id: ++this.ids };
      account.foods.set(food.id, { value: food, writtenAt: 0 });
      return [200, food];
    }
    const id = Number(path.split('/').pop());
    const row = account.foods.get(id);
    if (!row) return method === 'delete' ? [200, ''] : [404, { error: 'No está' }];
    if (row.writtenAt > writtenAt) return [200, row.value];
    if (method === 'delete') account.foods.delete(id);
    else account.foods.set(id, { value: { ...body, id }, writtenAt });
    return [200, method === 'delete' ? '' : { ...body, id }];
  }
}

/** One at a time by name, as the browser does between tabs. */
class Locks {
  private last = new Map<string, Promise<unknown>>();
  request = (name: string, ...rest: unknown[]) => {
    const job = rest.at(-1) as () => Promise<unknown>;
    const mine = (this.last.get(name) ?? Promise.resolve()).then(job, job);
    this.last.set(
      name,
      mine.catch(() => undefined),
    );
    return mine;
  };
}
class Channel {
  static all: Channel[] = [];
  onmessage: ((event: MessageEvent) => void) | null = null;
  constructor(public name: string) {
    Channel.all.push(this);
  }
  postMessage(data: unknown) {
    for (const other of Channel.all)
      if (other !== this && other.name === this.name) other.onmessage?.({ data } as MessageEvent);
  }
}

const dice = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const tick = async () => {
  for (let i = 0; i < 6; i++) await new Promise((next) => setImmediate(next));
  await new Promise((next) => setTimeout(next, 0));
};

class World {
  server = new Server();
  held: ((lose: boolean) => void)[] = [];
  fault: () => Fault = () => 'ok';
  life = 0;
  account = ACCOUNTS[0];
  tabs: Awaited<ReturnType<World['tab']>>[] = [];
  said: string[] = [];

  /** Holds each request until it is let go; the ones of an app already closed never get an answer. */
  adapter = (config: InternalAxiosRequestConfig) =>
    new Promise<never>((resolve, reject) => {
      const life = this.life;
      // The first time: after a 401 it is the same request again.
      const left = ((config as { left?: number }).left ??= Date.now());
      this.held.push((lose) => {
        const alive = life === this.life && !lose;
        const give = (status: number, data: unknown, type = 'application/json') => {
          if (!alive) return;
          const headers = new AxiosHeaders({ 'content-type': type });
          const response = { status, data, headers, config, statusText: '' };
          if (status < 300) resolve(response as never);
          else reject(new AxiosError(String(status), 'ERR', config, undefined, response as never));
        };
        const fail = () => alive && reject(new AxiosError('Network Error', 'ERR_NETWORK', config));
        if (config.url === '/auth/refresh') return give(200, { token: tokenOf(this.account) });
        const fault = this.fault();
        if (fault === 'before') return fail();
        if (fault === 'page') return give(200, '<html>', 'text/html; charset=utf-8');
        if (fault === 'page404') return give(404, '<html>', 'text/html');
        if (fault !== 'ok' && fault !== 'after') return give(Number(fault), { error: 'Ahora no' });
        this.server.now = left;
        const [status, data] = this.server.handle(config);
        if (fault === 'after') fail();
        else give(status, data);
      });
    });

  async tab() {
    vi.resetModules();
    const client = await import('../api/client');
    const pending = await import('../lib/pendingWrites');
    const food = await import('../lib/nutrition/logFood');
    const outbox = await import('../lib/workout/outbox');
    const { useWorkoutStore: store } = await import('../lib/workout/store');
    const { switchWorkoutAccount } = await import('../lib/workout/account');
    const { default: toast } = await import('react-hot-toast');
    vi.spyOn(toast, 'error').mockImplementation((text) => (this.said.push(String(text)), ''));
    client.default.defaults.adapter = this.adapter;
    const cache = new QueryClient();
    const enter = (email: string) => {
      client.invalidateAuthSession();
      client.setMemoryToken(tokenOf(email));
      return switchWorkoutAccount(email);
    };
    await enter(this.account);
    const flush = () =>
      Promise.all([pending.flushPendingWrites(cache), outbox.flushWorkoutOutbox(cache)]);
    return { pending, food, store, cache, enter, flush, outbox };
  }

  async open(tabs: number) {
    this.life++;
    // What was on its way when the app was closed may have arrived or not.
    for (const answer of this.held.splice(0)) answer(true);
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { locks: new Locks() }));
    Channel.all = [];
    this.tabs = [];
    for (let i = 0; i < tabs; i++) this.tabs.push(await this.tab());
  }

  async settle() {
    for (let quiet = 0; quiet < 3;) {
      await tick();
      const answers = this.held.splice(0);
      quiet = answers.length ? 0 : quiet + 1;
      for (const answer of answers) answer(false);
    }
  }
  waiting(email: string): { id: string; body: Partial<FoodLog>; undone?: true }[] {
    const raw = localStorage.getItem(`ascension_pending_writes:${encodeURIComponent(email)}`);
    return JSON.parse(raw ?? '[]');
  }
  outbox(email: string): { record: CompletedWorkout; refused?: string }[] {
    const raw = disk.get(`ascension-workout-account:${encodeURIComponent(email)}`);
    return raw ? JSON.parse(raw).state.outbox : [];
  }
}

const foodOf = (product: string, quantity: number, date = DAYS[0]) =>
  ({ date, mealIndex: 0, product, quantity, kcal: quantity }) as unknown as FoodLog;
const workoutOf = (id: string, name: string, exerciseId = 'bench') =>
  ({
    id: '',
    clientSessionId: id,
    name,
    startedAt: 1,
    finishedAt: 2,
    exercises: [{ id: 'row', exerciseId, notes: '', sets: [] }],
  }) as unknown as CompletedWorkout;

let world: World;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T09:00:00Z') });
  vi.stubGlobal('BroadcastChannel', Channel);
  localStorage.clear();
  sessionStorage.clear();
  disk.clear();
  world = new World();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const later = (minutes: number) => vi.setSystemTime(Date.now() + minutes * 60_000);

it.each([1, 2, 3, 4, 32, 42])(
  'arrives once, as it was left and in its account: sequence %i',
  { timeout: 120_000 },
  async (seed) => {
    const roll = dice(seed);
    const pick = <T>(list: readonly T[]): T => list[Math.floor(roll() * list.length)];
    const foods = new Map<string, { account: string; quantity: number | null }>();
    const weights = new Map<string, number>();
    const workouts = new Map<string, { account: string; own: boolean }>();
    const undos: { product: string; life: number; added: number; undo: () => unknown }[] = [];
    const tabs = seed % 2 ? 1 : 2;
    const log: string[] = [];
    world.fault = () => (roll() < 0.6 ? pick(NOT_NOW) : 'ok');
    await world.open(tabs);

    const rowOf = (email: string, product: string) =>
      [...world.server.accounts.get(email)!.foods.values()].find(
        ({ value }) => value.product === product,
      );
    const mine = () =>
      [...foods].filter(([, food]) => food.account === world.account && food.quantity !== null);

    for (let step = 0; step < 45; step++) {
      later(2);
      const tab = pick(world.tabs);
      const amount = 10 + step;
      const known = mine();
      const what = roll();
      if (what < 0.16) {
        const product = `${world.account}-${step}`;
        foods.set(product, { account: world.account, quantity: amount });
        const { cache } = tab;
        const undo = tab.food.logFood({ ...foodOf(product, amount) }, 'Añadido', () => cache);
        undos.push({ product, life: world.life, added: amount, undo });
        log.push(`añade ${product}`);
      } else if (what < 0.42 && known.length) {
        const [product, food] = pick(known);
        const row = rowOf(world.account, product);
        const waits = world
          .waiting(world.account)
          .find(({ body, undone }) => body.product === product && !undone && !('id' in body));
        const remove = roll() < 0.35;
        // The diary may have been read since it arrived without an answer, or not.
        if (waits && (!row || roll() < 0.5)) {
          if (remove) tab.pending.takeBack(waits.id);
          else tab.pending.correct(waits.id, { ...foodOf(product, amount) });
        } else if (row) {
          const { value } = row;
          if (remove)
            void tab.food
              .deleteFood({ id: value.id!, date: value.date, clientKey: value.clientKey }, () => 0)
              .catch(() => log.push('REHUSADO'));
          else
            void tab.food
              .changeFood(tab.cache, { ...value, quantity: amount })
              .catch(() => log.push('REHUSADO'));
        } else continue;
        food.quantity = remove ? null : amount;
        log.push(`${remove ? 'quita' : `cambia a ${amount}`} ${product}`);
      } else if (what < 0.47 && undos.length) {
        const { product, life, added, undo } = undos.pop()!;
        const food = foods.get(product)!;
        if (life !== world.life || food.account !== world.account) continue;
        // Its notice is gone by the time it has been changed.
        if (food.quantity !== added) continue;
        void undo();
        food.quantity = null;
        log.push(`deshace ${product}`);
      } else if (what < 0.6) {
        const date = pick(DAYS);
        weights.set(`${world.account} ${date}`, amount);
        void tab.pending.bodyWriter
          .post('/weights', { date, weight: amount })
          .catch(() => log.push('REHUSADO'));
        log.push(`pesa ${amount} el ${date}`);
      } else if (what < 0.66) {
        // Written on another device, later than anything waiting here.
        await world.settle();
        later(2);
        const date = pick(DAYS);
        weights.set(`${world.account} ${date}`, amount);
        world.server.accounts
          .get(world.account)!
          .weights.set(date, { value: amount, writtenAt: Date.now() });
        log.push(`otro móvil pesa ${amount} el ${date}`);
        later(2);
      } else if (what < 0.75) {
        const id = `${world.account.split('@')[0]}-s${step}`;
        const own = roll() < 0.4;
        const store = tab.store.getState();
        if (own)
          store.addPendingExercise({ id: `here-${id}`, name: `Ej ${id}` } as unknown as Exercise);
        store.queueWorkout(workoutOf(id, `Entreno ${id}`, own ? `here-${id}` : 'bench'));
        workouts.set(id, { account: world.account, own });
        void tab.flush();
        await tick();
        log.push(`termina ${id}`);
      } else if (what < 0.82) {
        await tick();
        await world.open(tabs);
        log.push('mata la app');
      } else if (what < 0.87) {
        await tick();
        world.account = ACCOUNTS.find((email) => email !== world.account)!;
        await Promise.all(world.tabs.map((each) => each.enter(world.account)));
        log.push(`entra ${world.account}`);
      } else {
        for (const each of world.tabs) void each.flush();
        log.push('reenvía');
      }
      await tick();
      if (roll() < 0.6) for (const answer of world.held.splice(0)) answer(false);
      if (roll() < 0.4) await world.settle();

      // What has not arrived is still here, waiting.
      for (const [product, { account, quantity }] of foods) {
        const row = rowOf(account, product);
        const there = quantity === null ? !row : row?.value.quantity === quantity;
        const here = world
          .waiting(account)
          .some(({ id, body }) => body.product === product || id === `food-log:${row?.value.id}`);
        expect(there || here, `${product} perdido\n${log.join('\n')}`).toBe(true);
      }
    }

    world.fault = () => 'ok';
    for (const email of ACCOUNTS) {
      world.account = email;
      await Promise.all(world.tabs.map((each) => each.enter(email)));
      for (let round = 0; round < 4; round++) {
        later(2);
        await world.settle();
        for (const each of world.tabs) void each.flush();
      }
      await world.settle();
    }

    const story = log.join('\n');
    expect(log, story).not.toContain('REHUSADO');
    for (const email of ACCOUNTS) {
      const account = world.server.accounts.get(email)!;
      expect(world.waiting(email), story).toEqual([]);
      expect(world.outbox(email), story).toEqual([]);
      const left = [...foods].filter(([, f]) => f.account === email && f.quantity !== null);
      expect(
        [...account.foods.values()].map(({ value }) => `${value.product}=${value.quantity}`).sort(),
        story,
      ).toEqual(left.map(([product, { quantity }]) => `${product}=${quantity}`).sort());
      for (const date of DAYS)
        expect(account.weights.get(date)?.value, `${date}\n${story}`).toBe(
          weights.get(`${email} ${date}`),
        );
      const done = [...workouts].filter(([, w]) => w.account === email);
      expect([...account.workouts.keys()].sort(), story).toEqual(done.map(([id]) => id).sort());
      const made = done.filter(([, w]) => w.own).map(([id]) => `Ej ${id}`);
      expect(account.exercises.map(({ name }) => name).sort(), story).toEqual(made.sort());
      for (const [id] of done.filter(([, w]) => w.own))
        expect(account.workouts.get(id)!.exercises[0].exerciseId, story).toMatch(/^server-/);
    }
  },
);

it.each(NOT_NOW)('nothing is given up when the answer is «%s»', async (fault) => {
  await world.open(1);
  const [tab] = world.tabs;
  world.fault = () => fault;
  void tab.food.logFood({ ...foodOf('Avena', 40) }, 'Añadido');
  void tab.pending.bodyWriter.post('/weights', { date: DAYS[0], weight: 80 });
  tab.store.getState().queueWorkout(workoutOf('s1', 'Torso'));
  void tab.flush();
  await world.settle();
  void tab.flush();
  await world.settle();
  expect(world.waiting(world.account)).toHaveLength(2);
  expect(world.outbox(world.account)).toEqual([{ record: workoutOf('s1', 'Torso') }]);
  world.fault = () => 'ok';
  void tab.flush();
  await world.settle();
  const { foods, weights, workouts } = world.server.accounts.get(world.account)!;
  expect([foods.size, weights.size, workouts.size]).toEqual([1, 1, 1]);
  expect(world.waiting(world.account)).toEqual([]);
  expect(world.outbox(world.account)).toEqual([]);
});

it('one that never gets in does not hold the ones behind it', async () => {
  await world.open(1);
  const [tab] = world.tabs;
  world.fault = () => 'before';
  void tab.food.logFood({ ...foodOf('Avena', 1) }, 'Añadido');
  void tab.food.logFood({ ...foodOf('inválido', 1) }, 'Añadido');
  void tab.food.logFood({ ...foodOf('Arroz', 1) }, 'Añadido');
  const store = tab.store.getState();
  const own = (name: string) => ({ id: `here-${name}`, name }) as unknown as Exercise;
  store.addPendingExercise(own('atascado'));
  store.addPendingExercise(own('Remo'));
  store.queueWorkout(workoutOf('s1', 'Uno'));
  store.queueWorkout(workoutOf('s2', 'atascado'));
  store.queueWorkout(workoutOf('s3', 'Con el atascado', 'here-atascado'));
  store.queueWorkout(workoutOf('s4', 'Con el otro', 'here-Remo'));
  await world.settle();
  world.fault = () => 'ok';
  void tab.flush();
  await world.settle();
  const { foods, workouts } = world.server.accounts.get(world.account)!;
  expect([...foods.values()].map(({ value }) => value.product)).toEqual(['Avena', 'Arroz']);
  expect([...workouts.keys()]).toEqual(['s1', 's4']);
  // The refused one is said, and the ones the server cannot with stay here.
  expect(world.said).toContain('Un registro pendiente no era válido y no se ha guardado.');
  expect(world.outbox(world.account).map(({ record }) => record.clientSessionId)).toEqual([
    's2',
    's3',
  ]);
});

it('the exercises of one account never go to the one that comes in meanwhile', async () => {
  await world.open(1);
  const [tab] = world.tabs;
  const store = tab.store.getState();
  store.addPendingExercise({ id: 'here', name: 'Remo' } as unknown as Exercise);
  store.queueWorkout(workoutOf('s1', 'Torso', 'here'));
  void tab.flush();
  await tick();
  // The list of exercises is on its way: its answer comes with the other account already in.
  expect(world.held).toHaveLength(1);
  world.account = ACCOUNTS[1];
  await tab.enter(world.account);
  await world.settle();
  expect(world.server.accounts.get(ACCOUNTS[1])!.exercises).toEqual([]);
  expect(world.outbox(ACCOUNTS[0])).toHaveLength(1);
});

it('tried again and again without a network, it still does not replace what was written later elsewhere', async () => {
  await world.open(1);
  const [tab] = world.tabs;
  world.fault = () => 'before';
  void tab.pending.bodyWriter.post('/weights', { date: DAYS[0], weight: 80 });
  await world.settle();
  later(30);
  const { weights } = world.server.accounts.get(world.account)!;
  weights.set(DAYS[0], { value: 79, writtenAt: Date.now() });
  later(30);
  void tab.flush();
  await world.settle();
  world.fault = () => 'ok';
  void tab.flush();
  await world.settle();
  expect(weights.get(DAYS[0])!.value).toBe(79);
  expect(world.waiting(world.account)).toEqual([]);
});
