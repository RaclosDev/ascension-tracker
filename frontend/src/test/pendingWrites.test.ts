import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AxiosError, type AxiosResponse } from 'axios';
import { QueryClient } from '@tanstack/react-query';

const { post, remove, account } = vi.hoisted(() => ({
  post: vi.fn(),
  remove: vi.fn(),
  account: { name: 'leo@test' },
}));
vi.mock('../api/client', () => ({ default: { post, delete: remove }, memoryToken: 'token' }));
vi.mock('../lib/workout/accountIdentity', () => ({
  getWorkoutAccount: () => account.name,
  getWorkoutAccountRevision: () => account.name,
}));
import { bodyWriter, flushPendingWrites, sendOrKeep, takeBack } from '../lib/pendingWrites';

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
    await bodyWriter.delete('/weights/2026-12-22');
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
    for (const error of [new AxiosError('x', 'ERR_CANCELED'), refused(401), refused(502)]) {
      post.mockRejectedValue(error);
      expect(await sendOrKeep('/nutrition/logs', { date: '2026-12-22' })).toBeNull();
    }
    expect(waiting()).toHaveLength(3);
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
