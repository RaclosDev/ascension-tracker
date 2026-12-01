import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

import api from '../../api/client';
import {
  NATIVE_PUSH_CHANGED,
  captureNativePushLaunch,
  nativePushActive,
  nativePushUsable,
  nativeState,
  nativeToken,
  recheckNativeState,
  startNativePush,
  syncNativeDevice,
  unregisterNativeDevice,
} from '../../lib/android/nativePush';
import { takeNativeEndpointForLogout } from '../../lib/android/registeredDevice';

const mockedApi = vi.mocked(api);
const TOKEN = 'fcm:token_de_prueba-1234567890';
const APP_REFERRER = 'android-app://es.raclos.ascension.twa/';

function launch(url: string, referrer = APP_REFERRER) {
  window.history.replaceState(null, '', url);
  Object.defineProperty(document, 'referrer', { value: referrer, configurable: true });
  return captureNativePushLaunch();
}

beforeEach(() => {
  sessionStorage.setItem('ascension:android-app', '1');
  mockedApi.get.mockReset();
  mockedApi.post.mockReset();
  mockedApi.delete.mockReset();
});

afterEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  launch('/', '');
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('avisos nativos de la app', () => {
  it('keeps the state and token the app sends and removes them from the URL', () => {
    expect(launch(`/dashboard?avisos=si#avisos-token=${TOKEN}`)).toBeNull();
    expect(nativeState()).toBe('si');
    expect(nativeToken()).toBe(TOKEN);
    expect(nativePushActive()).toBe(true);
    expect(window.location.pathname + window.location.search + window.location.hash).toBe(
      '/dashboard',
    );
  });

  it('accepts the token URL-encoded', () => {
    launch(`/?avisos=si#avisos-token=${encodeURIComponent(TOKEN)}`);
    expect(nativeToken()).toBe(TOKEN);
  });

  it('ignores a token that does not come from the app', () => {
    launch(`/?avisos=si#avisos-token=${TOKEN}`, 'https://evil.example/');
    expect(nativeToken()).toBeNull();
    expect(nativePushActive()).toBe(false);
  });

  it('stays on Chrome notifications when the app sends nothing (no Firebase)', () => {
    launch('/dashboard');
    expect(nativePushActive()).toBe(false);
  });

  it('reports the new state when coming back from the native screen', () => {
    launch(`/?avisos=preguntar#avisos-token=${TOKEN}`);
    expect(launch('/settings?vuelta-avisos=abc&avisos=no')).toBe('no');
    expect(window.location.search).toBe('');
  });

  it('opens the native screen with a return path that reloads the page', () => {
    const assign = vi.fn();
    vi.stubGlobal('location', {
      ...window.location,
      assign,
      href: 'https://x.test/settings?a=1',
      origin: 'https://x.test',
    });
    startNativePush();
    const url = assign.mock.calls[0][0] as string;
    expect(url).toMatch(
      /^intent:\/\/avisos-nativos\?return=%2Fsettings%3Fa%3D1%26vuelta-avisos%3D/,
    );
    expect(url).toContain('scheme=ascension-auth;package=es.raclos.ascension.twa;');
  });

  it('uses the app only when the server can send through FCM', async () => {
    launch(`/?avisos=si#avisos-token=${TOKEN}`);
    mockedApi.get.mockResolvedValueOnce({ data: { publicKey: 'k', nativePush: false } });
    expect(await nativePushUsable()).toBe(false);
  });

  it('registers the phone once and drops it on logout and when turned off', async () => {
    launch(`/?avisos=si#avisos-token=${TOKEN}`);
    mockedApi.post.mockResolvedValue({ data: {} });
    expect(await syncNativeDevice()).toBe(true);
    expect(await syncNativeDevice()).toBe(true);
    expect(mockedApi.post).toHaveBeenCalledTimes(1);
    expect(mockedApi.post).toHaveBeenCalledWith('/push/native-devices', { token: TOKEN });

    expect(takeNativeEndpointForLogout()).toBe(`fcm-token:${TOKEN}`);
    expect(takeNativeEndpointForLogout()).toBeNull();

    mockedApi.delete.mockResolvedValue({ data: {} });
    await unregisterNativeDevice();
    expect(mockedApi.delete).toHaveBeenCalledWith('/push/native-devices', {
      data: { token: TOKEN },
    });
  });

  it('does not register a phone where Android does not allow notifications', async () => {
    launch(`/?avisos=no#avisos-token=${TOKEN}`);
    expect(await syncNativeDevice()).toBe(false);
    expect(mockedApi.post).not.toHaveBeenCalled();
  });

  it('asks the app through the server when coming back and announces a change', async () => {
    vi.useFakeTimers();
    launch(`/?avisos=si#avisos-token=${TOKEN}`);
    mockedApi.post.mockResolvedValueOnce({ data: {} });
    await syncNativeDevice();
    mockedApi.post.mockResolvedValueOnce({ data: { probe: 'p-1' } });
    mockedApi.get
      .mockResolvedValueOnce({ data: { enabled: null } })
      .mockResolvedValueOnce({ data: { enabled: false } });
    const changed = vi.fn();
    window.addEventListener(NATIVE_PUSH_CHANGED, changed);
    const done = recheckNativeState();
    await vi.advanceTimersByTimeAsync(1_500);
    await done;
    window.removeEventListener(NATIVE_PUSH_CHANGED, changed);
    expect(mockedApi.get).toHaveBeenCalledWith('/push/native-devices/probes/p-1');
    expect(nativeState()).toBe('no');
    expect(changed).toHaveBeenCalledOnce();
  });
});
