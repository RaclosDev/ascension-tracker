import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let report: typeof import('../lib/clientErrors').reportClientError;
const send = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
const sent = () =>
  send.mock.calls.map(([, init]) => JSON.parse((init as RequestInit).body as string));

beforeEach(async () => {
  vi.resetModules();
  send.mockClear();
  vi.stubGlobal('fetch', send);
  vi.stubEnv('PROD', true);
  window.history.replaceState(null, '', '/entrenador/atletas/42?nombre=ana');
  ({ reportClientError: report } = await import('../lib/clientErrors'));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  window.history.replaceState(null, '', '/');
});

it('says what broke and where, without anything that points to a person', async () => {
  const error = new Error('No encaja ana@example.com en /x?token=abc con 123456789');
  report('render', error);
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  const [body] = sent();
  expect(body).toMatchObject({ kind: 'render', route: '/entrenador/atletas/:id' });
  expect(JSON.stringify(body)).not.toMatch(/ana@|token=abc|123456789|nombre=/);
  expect(send.mock.calls[0][1]).toMatchObject({ credentials: 'omit' });
});

it('sends each failure once, five at most, and never those of a request', async () => {
  report('error', Object.assign(new Error('Network Error'), { isAxiosError: true }));
  for (const name of ['a', 'a', 'b', 'c', 'd', 'e', 'f', 'g']) report('error', new Error(name));
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(5));
  expect(sent().map((body) => body.message)).toEqual(['a', 'b', 'c', 'd', 'e']);
});
