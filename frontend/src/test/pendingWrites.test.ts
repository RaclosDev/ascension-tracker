import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AxiosError, type AxiosResponse } from 'axios';
import { QueryClient, QueryObserver } from '@tanstack/react-query';

const { post, put, remove, account } = vi.hoisted(() => ({
  post: vi.fn(),
  put: vi.fn(),
  remove: vi.fn(),
  account: { name: 'leo@test' },
}));
vi.mock('../api/client', () => ({ default: { post, put, delete: remove }, memoryToken: 'token' }));
vi.mock('../lib/workout/accountIdentity', () => ({
  getWorkoutAccount: () => account.name,
  getWorkoutAccountRevision: () => account.name,
}));
import { bodyWriter, flushPendingWrites, sendOrKeep, takeBack } from '../lib/pendingWrites';
import { invalidateDiary } from '../lib/nutrition/invalidateDiary';
import { nutritionDayQuery, weightsQuery } from '../lib/queries';
import { changeFood, deleteFood } from '../lib/nutrition/logFood';
import type { FoodLog } from '../types/api';

const offline = () => new AxiosError('Network Error', 'ERR_NETWORK');
const refused = (status: number) =>
  new AxiosError('no', 'ERR_BAD_REQUEST', undefined, undefined, { status } as AxiosResponse);
const waiting = (name = account.name) =>
  JSON.parse(localStorage.getItem(`ascension_pending_writes:${encodeURIComponent(name)}`) ?? '[]');

beforeEach(() => {
  localStorage.clear();
  account.name = 'leo@test';
});
afterEach(() => vi.clearAllMocks());

describe('lo apuntado sin red', () => {
  it('se guarda, con un solo peso por día, y sale al volver la red', async () => {
    post.mockRejectedValue(offline());
    expect(await sendOrKeep('/weights', { date: '2026-12-22', weight: 80 })).toBeNull();
    await sendOrKeep('/weights', { date: '2026-12-22', weight: 81 });
    expect(waiting()).toHaveLength(1);
    expect(waiting()[0].body.weight).toBe(81);

    post.mockReset().mockResolvedValue({ data: {} });
    await flushPendingWrites(new QueryClient());
    expect(post).toHaveBeenCalledTimes(1);
    expect(waiting()).toEqual([]);
  });

  it('reenvía la comida con la misma clave, para no apuntarla dos veces', async () => {
    post.mockRejectedValue(offline());
    await sendOrKeep('/nutrition/logs', { date: '2026-12-22', product: 'Arroz' });
    const key = post.mock.calls[0][2].headers['Idempotency-Key'];
    post.mockReset().mockResolvedValue({ data: {} });
    await flushPendingWrites(new QueryClient());
    expect(post.mock.calls[0][2].headers['Idempotency-Key']).toBe(key);
  });

  it('no guarda lo que el servidor rechaza', async () => {
    post.mockRejectedValue(refused(400));
    await expect(sendOrKeep('/steps', { date: '2026-12-22', steps: 1 })).rejects.toThrow();
    expect(waiting()).toEqual([]);
  });

  it('al reenviar descarta lo inválido y conserva lo que falla por el servidor', async () => {
    post.mockRejectedValue(offline());
    await sendOrKeep('/steps', { date: '2026-12-21', steps: 1 });
    await sendOrKeep('/steps', { date: '2026-12-22', steps: 2 });
    post.mockReset().mockRejectedValueOnce(refused(400)).mockRejectedValueOnce(refused(503));
    await flushPendingWrites(new QueryClient());
    expect(waiting().map((w: { id: string }) => w.id)).toEqual(['steps:2026-12-22']);
  });

  it('no envía lo de una cuenta desde otra', async () => {
    post.mockRejectedValue(offline());
    await sendOrKeep('/weights', { date: '2026-12-22', weight: 80 });
    account.name = 'mia@test';
    post.mockReset().mockResolvedValue({ data: {} });
    await flushPendingWrites(new QueryClient());
    expect(post).not.toHaveBeenCalled();
    expect(waiting('leo@test')).toHaveLength(1);
  });

  it('borrar el día quita también lo que esperaba', async () => {
    post.mockRejectedValue(offline());
    await bodyWriter.post('/weights', { date: '2026-12-22', weight: 80 });
    remove.mockResolvedValue({});
    await bodyWriter.delete('/weights', '2026-12-22');
    expect(waiting()).toEqual([]);
  });

  it('está a salvo desde el toque, antes de que nadie conteste', async () => {
    let ok!: (value: unknown) => void;
    post.mockImplementation(() => new Promise((resolve) => (ok = resolve)));
    const sent = sendOrKeep('/nutrition/logs', { date: '2026-12-22', product: 'Arroz' });
    expect(waiting()).toHaveLength(1);
    ok({ data: { id: 1 } });
    await sent;
    expect(waiting()).toEqual([]);
  });

  it('el peso escrito durante el reenvío llega después y no se pierde', async () => {
    post.mockRejectedValue(offline());
    await sendOrKeep('/weights', { date: '2026-12-22', weight: 80 });
    const answers: ((value: unknown) => void)[] = [];
    post.mockReset().mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
    const flushing = flushPendingWrites(new QueryClient());
    const newer = sendOrKeep('/weights', { date: '2026-12-22', weight: 81 });
    expect(post).toHaveBeenCalledTimes(1);
    answers[0]({ data: {} });
    await flushing;
    expect(waiting()[0].body.weight).toBe(81);
    answers[1]({ data: {} });
    await newer;
    expect(post).toHaveBeenLastCalledWith('/weights', { date: '2026-12-22', weight: 81 });
    expect(waiting()).toEqual([]);
  });

  it('una comida quitada sin saber si llegó se busca por su clave y se borra', async () => {
    post.mockRejectedValue(offline());
    await sendOrKeep('/nutrition/logs', { date: '2026-12-22', product: 'Arroz' }, 'food:1');
    takeBack('food:1');
    post.mockReset().mockResolvedValue({ data: { id: 7 } });
    remove.mockRejectedValueOnce(offline()).mockResolvedValue({});
    await flushPendingWrites(new QueryClient());
    expect(waiting()).toHaveLength(1);
    const client = new QueryClient();
    const reread = vi.spyOn(client, 'invalidateQueries');
    await flushPendingWrites(client);
    await vi.waitFor(() => expect(reread).toHaveBeenCalledWith({ queryKey: ['nutritionData'] }));
    expect(post.mock.calls[1][2].headers['Idempotency-Key']).toBe('food:1');
    expect(remove).toHaveBeenLastCalledWith('/nutrition/logs/7');
    expect(waiting()).toEqual([]);
  });

  it('con la sesión caducada o el servidor caído se queda aquí', async () => {
    const errors = [new AxiosError('x', 'ERR_CANCELED'), ...[401, 429, 500, 502].map(refused)];
    for (const error of errors) {
      post.mockRejectedValue(error);
      expect(await sendOrKeep('/nutrition/logs', { date: '2026-12-22' })).toBeNull();
    }
    expect(waiting()).toHaveLength(5);
  });

  it('la misma cifra escrita otra vez no se da por enviada con la primera', async () => {
    const answers: { ok: (value: unknown) => void; no: (reason: unknown) => void }[] = [];
    post.mockImplementation(() => new Promise((ok, no) => answers.push({ ok, no })));
    const sent = [80, 81, 80].map((weight) =>
      sendOrKeep('/weights', { date: '2026-12-22', weight }),
    );
    answers[0].ok({ data: {} });
    await sent[0];
    await vi.waitFor(() => expect(answers).toHaveLength(2));
    answers[1].ok({ data: {} });
    await sent[1];
    await vi.waitFor(() => expect(answers).toHaveLength(3));
    answers[2].no(offline());
    await sent[2];
    expect(waiting()[0].body.weight).toBe(80);
  });

  it('borrar y corregir también esperan aquí, y la app se puede cerrar', async () => {
    remove.mockRejectedValue(offline());
    put.mockRejectedValue(offline());
    post.mockRejectedValue(offline());
    await bodyWriter.post('/weights', { date: '2026-12-22', weight: 80 });
    expect(await bodyWriter.delete('/weights', '2026-12-22')).toBeNull();
    const client = new QueryClient();
    const food = { id: 7, date: '2026-12-22', kcal: 100 } as FoodLog;
    expect(await changeFood(client, food)).toBeNull();
    expect(await deleteFood({ id: 8, date: '2026-12-22' }, vi.fn())).toBeNull();
    expect(waiting()).toHaveLength(3);

    post.mockReset();
    remove.mockReset().mockRejectedValueOnce(refused(404)).mockResolvedValue({});
    put.mockReset().mockResolvedValue({ data: {} });
    await flushPendingWrites(client);
    expect(post).not.toHaveBeenCalled();
    expect(remove.mock.calls).toEqual([['/weights/2026-12-22'], ['/nutrition/logs/8']]);
    expect(put).toHaveBeenCalledExactlyOnceWith('/nutrition/logs/7', food);
    expect(waiting()).toEqual([]);
  });

  it('de una misma comida solo espera lo último: borrada, su corrección ya no sale', async () => {
    put.mockRejectedValue(offline());
    remove.mockRejectedValue(offline());
    await changeFood(new QueryClient(), { id: 7, date: '2026-12-22' } as FoodLog);
    await deleteFood({ id: 7, date: '2026-12-22' }, vi.fn());
    expect(waiting().map((w: { method: string }) => w.method)).toEqual(['delete']);
  });

  it('borrada la comida, lo que quedaba por reenviar de ella ya no vuelve a salir', async () => {
    post.mockRejectedValue(offline());
    await sendOrKeep('/nutrition/logs', { date: '2026-12-22', product: 'Arroz' }, 'food:1');
    remove.mockReset().mockResolvedValue({});
    await deleteFood({ id: 7, date: '2026-12-22', clientKey: 'food:1' }, vi.fn());
    expect(waiting()).toEqual([]);
  });

  it('lo ya reenviado se queda a la vista aunque la red caiga después', async () => {
    const date = '2026-12-22';
    post.mockRejectedValue(offline());
    await sendOrKeep('/nutrition/logs', { date, product: 'Arroz' });
    await sendOrKeep('/weights', { date, weight: 81 });
    await sendOrKeep('/steps', { date, steps: 9 });
    const client = new QueryClient();
    client.setQueryData(nutritionDayQuery(date).queryKey, {
      foodLogs: [],
      macros: {} as never,
      meals: [],
    });
    client.setQueryData(weightsQuery.queryKey, [{ date, weight: 80 }]);
    post
      .mockReset()
      .mockResolvedValueOnce({ data: { id: 7, date, kcal: 100 } })
      .mockResolvedValueOnce({ data: {} })
      .mockRejectedValue(offline());
    await flushPendingWrites(client);
    expect(waiting()).toHaveLength(1);
    expect(client.getQueryData(nutritionDayQuery(date).queryKey)?.foodLogs).toHaveLength(1);
    expect(client.getQueryData(weightsQuery.queryKey)).toEqual([{ date, weight: 81 }]);
  });

  it('la primera lectura del diario, si salió antes del cambio, empieza de nuevo', async () => {
    const client = new QueryClient();
    const answers: ((value: string) => void)[] = [];
    const queryFn = vi.fn(() => new Promise<string>((resolve) => answers.push(resolve)));
    const seen = new QueryObserver(client, { queryKey: ['nutritionData', 'x'], queryFn });
    const stop = seen.subscribe(() => {});
    void invalidateDiary(client);
    await vi.waitFor(() => expect(queryFn).toHaveBeenCalledTimes(2));
    answers[1]('nuevo');
    answers[0]('viejo');
    await vi.waitFor(() => expect(seen.getCurrentResult().data).toBe('nuevo'));
    stop();
  });

  it('si falta un permiso lo dice al apuntarlo, y no tira lo que ya esperaba', async () => {
    post.mockRejectedValue(offline());
    await sendOrKeep('/steps', { date: '2026-12-21', steps: 1 });
    post.mockRejectedValue(refused(403));
    await expect(sendOrKeep('/steps', { date: '2026-12-22', steps: 2 })).rejects.toThrow();
    await flushPendingWrites(new QueryClient());
    expect(waiting().map((w: { id: string }) => w.id)).toEqual(['steps:2026-12-21']);
  });

  it('lo que ha esperado dice cuánto, para no pisar lo escrito después en otro móvil', async () => {
    const date = '2026-12-20';
    post.mockRejectedValue(offline());
    const now = vi.spyOn(Date, 'now');
    now.mockReturnValue(1_000_000);
    await sendOrKeep('/weights', { date, weight: 80 });
    now.mockReturnValue(1_000_000 + 150_000);
    post.mockReset().mockResolvedValue({ data: { date, weight: 79.5 } });
    const client = new QueryClient();
    client.setQueryData(weightsQuery.queryKey, [{ date, weight: 79 }]);
    await flushPendingWrites(client);
    now.mockRestore();
    expect(post).toHaveBeenCalledExactlyOnceWith('/weights?ago=90', { date, weight: 80 });
    expect(client.getQueryData(weightsQuery.queryKey)).toEqual([{ date, weight: 79.5 }]);
  });

  it.each([30_000, 300_000])(
    'corregido mientras el anterior tardaba %i ms, no cuenta como más viejo que él',
    async (took) => {
      const date = '2026-12-22';
      const now = vi.spyOn(Date, 'now');
      now.mockReturnValue(1_000_000);
      let answer!: (value: unknown) => void;
      post.mockReset().mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
      post.mockResolvedValue({ data: {} });
      const first = sendOrKeep('/weights', { date, weight: 79 });
      const second = sendOrKeep('/weights', { date, weight: 78 });
      now.mockReturnValue(1_000_000 + took);
      answer({ data: {} });
      await Promise.all([first, second]);
      now.mockRestore();
      expect(post).toHaveBeenLastCalledWith('/weights', { date, weight: 78 });
    },
  );

  it('uno que el servidor no sabe guardar no retiene a los demás', async () => {
    post.mockRejectedValue(offline());
    await sendOrKeep('/steps', { date: '2026-12-21', steps: 1 });
    await sendOrKeep('/steps', { date: '2026-12-22', steps: 2 });
    post.mockReset().mockRejectedValueOnce(refused(500)).mockResolvedValue({ data: {} });
    await flushPendingWrites(new QueryClient());
    expect(waiting().map((w: { id: string }) => w.id)).toEqual(['steps:2026-12-21']);
  });

  it('con el móvil lleno no deja guardada una cifra vieja que saldría después', async () => {
    post.mockRejectedValue(offline());
    await sendOrKeep('/weights', { date: '2026-12-22', weight: 80 });
    await sendOrKeep('/nutrition/logs', { date: '2026-12-22', product: 'Té' }, 'food:1');
    const size = localStorage.getItem('ascension_pending_writes:leo%40test')!.length;
    const setItem = Storage.prototype.setItem;
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if (value.length >= size) throw new DOMException('full', 'QuotaExceededError');
      setItem.call(this, key, value);
    });
    await expect(sendOrKeep('/weights', { date: '2026-12-22', weight: 81.55 })).rejects.toThrow();
    expect(waiting().map((w: { id: string }) => w.id)).toEqual(['food:1']);
    full.mockRestore();
    const long = 'x'.repeat(50);
    await sendOrKeep('/nutrition/logs', { date: '2026-12-22', product: long }, 'food:2');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (value.includes('undone')) throw new DOMException('full', 'QuotaExceededError');
      setItem.call(this, key, value);
    });
    takeBack('food:2');
    expect(waiting().map((w: { id: string }) => w.id)).toEqual(['food:1']);
    vi.restoreAllMocks();
  });

  it('no reenvía lo que otra pestaña está enviando', async () => {
    post.mockRejectedValue(offline());
    await sendOrKeep('/weights', { date: '2026-12-22', weight: 80 });
    post.mockReset().mockResolvedValue({ data: {} });
    let free!: () => void;
    const other = new Promise<void>((resolve) => (free = resolve));
    vi.stubGlobal('navigator', {
      locks: { request: (_: string, __: object, job: () => unknown) => other.then(job) },
    });
    const flushing = flushPendingWrites(new QueryClient());
    // The other tab gets its answer while this one waits for its turn.
    localStorage.clear();
    free();
    await flushing;
    vi.unstubAllGlobals();
    expect(post).not.toHaveBeenCalled();
  });
});
