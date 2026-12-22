import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import api, { exportUserPhotos } from '../api/client';
import { isReauthPending, settleReauth, subscribeReauth } from '../auth/reauthRequest';

const adapter = vi.fn();
const original = api.defaults.adapter;
const answer = (config: InternalAxiosRequestConfig, status: number, data: unknown) => {
  const response = { config, status, data, headers: {}, statusText: '' };
  if (status < 400) return response;
  throw new AxiosError('refused', undefined, config, null, response);
};
const stale = { error: 'Vuelve a entrar', code: 'REAUTH_REQUIRED' };
let stop: () => void = () => {};

beforeEach(() => {
  api.defaults.adapter = adapter;
  adapter.mockReset();
});
afterEach(() => {
  stop();
  api.defaults.adapter = original;
});

it('asks to confirm who they are and then repeats the request', async () => {
  stop = subscribeReauth(() => undefined);
  adapter
    .mockImplementationOnce(async (config) => answer(config, 403, stale))
    .mockImplementationOnce(async (config) => answer(config, 200, 'ok'));
  const request = api.delete('/auth/account');
  await vi.waitFor(() => expect(isReauthPending()).toBe(true));
  settleReauth(true);
  expect((await request).data).toBe('ok');
  expect(adapter).toHaveBeenCalledTimes(2);
});

it('reads the refusal of a file too, and gives up when they close the dialog', async () => {
  stop = subscribeReauth(() => undefined);
  const blob = Object.assign(new Blob([JSON.stringify(stale)], { type: 'application/json' }), {
    text: async () => JSON.stringify(stale),
  });
  adapter.mockImplementation(async (config) => answer(config, 403, blob));
  const request = exportUserPhotos();
  await vi.waitFor(() => expect(isReauthPending()).toBe(true));
  settleReauth(false);
  await expect(request).rejects.toMatchObject({ response: { data: stale } });
  expect(adapter).toHaveBeenCalledTimes(1);
});

it('does not wait for ever when nobody can ask', async () => {
  stop = () => undefined;
  adapter.mockImplementation(async (config) => answer(config, 403, stale));
  await expect(api.delete('/auth/account')).rejects.toMatchObject({ response: { status: 403 } });
});

it('tells the server the time zone of the device', async () => {
  adapter.mockImplementation(async (config) => answer(config, 200, null));
  await api.get('/dashboard');
  expect(adapter.mock.calls[0][0].headers['X-Time-Zone']).toBe(
    Intl.DateTimeFormat().resolvedOptions().timeZone,
  );
});
