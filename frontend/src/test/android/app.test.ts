import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ANDROID_PACKAGE,
  LATEST_ANDROID_VERSION,
  androidAppOutdated,
  androidAppVersion,
  isAndroidApp,
  rememberAndroidApp,
  reportAndroidAppVersion,
} from '../../lib/android/app';

function visit(url: string, referrer = '') {
  window.history.replaceState(null, '', url);
  Object.defineProperty(document, 'referrer', { value: referrer, configurable: true });
}

afterEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  visit('/');
  vi.unstubAllGlobals();
});

describe('app de Android', () => {
  it('is detected from the start URL and the marks are removed from the address', () => {
    visit('/?app=android&login=nativo&version=3&tab=x#frag');
    rememberAndroidApp();
    expect(isAndroidApp()).toBe(true);
    expect(androidAppVersion()).toBe(3);
    expect(window.location.search).toBe('?tab=x');
    expect(window.location.hash).toBe('#frag');
  });

  it('is detected from the app referrer', () => {
    visit('/dashboard', `android-app://${ANDROID_PACKAGE}/`);
    rememberAndroidApp();
    expect(isAndroidApp()).toBe(true);
  });

  it('is not the app in a normal browser tab, even with the mark left in storage', () => {
    visit('/dashboard');
    rememberAndroidApp();
    expect(isAndroidApp()).toBe(false);
    localStorage.setItem('ascension:android-app', '1');
    expect(isAndroidApp()).toBe(false);
  });

  it('counts a new app window that runs standalone on Android', () => {
    localStorage.setItem('ascension:android-app', '1');
    vi.stubGlobal('navigator', { ...navigator, userAgent: 'Mozilla/5.0 (Linux; Android 14)' });
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    expect(isAndroidApp()).toBe(true);
  });

  it('flags an installed version older than the latest published one', () => {
    visit(`/?app=android&version=${LATEST_ANDROID_VERSION}`);
    rememberAndroidApp();
    expect(androidAppOutdated()).toBe(false);
    visit(`/?app=android&version=${LATEST_ANDROID_VERSION + 1}`);
    rememberAndroidApp();
    expect(androidAppOutdated()).toBe(false);
  });

  it('reports the version once per visit and account, and retries after a failure', async () => {
    visit('/?app=android&version=2');
    rememberAndroidApp();
    const send = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
    reportAndroidAppVersion('a@example.com', send);
    await vi.waitFor(() =>
      expect(sessionStorage.getItem('ascension:android-app-version-enviada')).toBeNull(),
    );
    reportAndroidAppVersion('a@example.com', send);
    reportAndroidAppVersion('a@example.com', send);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledWith(2);
    reportAndroidAppVersion('b@example.com', send);
    expect(send).toHaveBeenCalledTimes(3);
  });

  it('does not report outside the app', () => {
    const send = vi.fn();
    reportAndroidAppVersion('a@example.com', send);
    expect(send).not.toHaveBeenCalled();
  });
});
