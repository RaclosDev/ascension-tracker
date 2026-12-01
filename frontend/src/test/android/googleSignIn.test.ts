import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  initAndroidGoogleSignIn,
  nativeGoogleSignInAvailable,
  nativeGoogleSignInUrl,
  takeNativeGoogleResult,
} from '../../lib/android/googleSignIn';

const NONCE = 'n0nce-de-prueba-1234567890';

function token(nonce: string) {
  const part = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, '');
  return `${part({ alg: 'RS256' })}.${part({ nonce, sub: '1' })}.firma`;
}

function askedFor(nonce: string, at = Date.now()) {
  localStorage.setItem('ascension:android-google-nonce', JSON.stringify({ nonce, at }));
}

let stop: (() => void) | undefined;

beforeEach(() => {
  sessionStorage.setItem('ascension:android-app', '1');
});

afterEach(() => {
  stop?.();
  stop = undefined;
  takeNativeGoogleResult();
  sessionStorage.clear();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});

describe('acceso nativo con Google', () => {
  it('is offered only by app versions that bring it', () => {
    stop = initAndroidGoogleSignIn();
    expect(nativeGoogleSignInAvailable()).toBe(false);
    stop();
    window.history.replaceState(null, '', '/?app=android&login=nativo');
    stop = initAndroidGoogleSignIn();
    expect(nativeGoogleSignInAvailable()).toBe(true);
  });

  it('builds an intent back to the current page with a one-use mark', () => {
    window.history.replaceState(null, '', '/login?modo=registro');
    const url = nativeGoogleSignInUrl(NONCE);
    expect(url).toMatch(/^intent:\/\/google\?/);
    expect(url).toContain('scheme=ascension-auth;package=es.raclos.ascension.twa;');
    const query = new URLSearchParams(url.slice('intent://google?'.length, url.indexOf('#')));
    expect(query.get('nonce')).toBe(NONCE);
    expect(query.get('return')).toBe('/login?modo=registro&vuelta=n0nce-de');
  });

  it('accepts a token carrying the nonce it asked for and clears the URL', () => {
    askedFor(NONCE);
    const credential = token(NONCE);
    window.history.replaceState(
      null,
      '',
      `/login?vuelta=abc#google-credential=${encodeURIComponent(credential)}`,
    );
    stop = initAndroidGoogleSignIn();
    expect(takeNativeGoogleResult()).toEqual({ credential });
    expect(window.location.href).not.toContain('google-credential');
    expect(window.location.search).toBe('');
  });

  it('rejects a token it did not ask for, such as a link planted by someone else', () => {
    askedFor(NONCE);
    window.history.replaceState(null, '', `/login#google-credential=${token('otro-nonce-0000')}`);
    stop = initAndroidGoogleSignIn();
    expect(takeNativeGoogleResult()).toEqual({ error: 'unexpected' });

    window.history.replaceState(null, '', `/login#google-credential=${token(NONCE)}`);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    // The nonce is single use: a second token is not accepted either.
    expect(takeNativeGoogleResult()).toEqual({ error: 'unexpected' });
  });

  it('passes on that the native picker is unavailable', () => {
    window.history.replaceState(null, '', '/login#google-error=unavailable');
    stop = initAndroidGoogleSignIn();
    expect(takeNativeGoogleResult()).toEqual({ error: 'unavailable' });
    window.history.replaceState(null, '', '/login#google-error=algo');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(takeNativeGoogleResult()).toEqual({ error: 'failed' });
  });

  it('passes on the Android error detail so a misconfiguration is visible', () => {
    window.history.replaceState(
      null,
      '',
      `/login#google-error=failed&detail=${encodeURIComponent('TYPE_UNKNOWN: [28444] Developer console is not set up correctly.')}`,
    );
    stop = initAndroidGoogleSignIn();
    expect(takeNativeGoogleResult()).toEqual({
      error: 'failed',
      detail: 'TYPE_UNKNOWN: [28444] Developer console is not set up correctly.',
    });
    expect(window.location.hash).toBe('');
  });

  it('ignores a stale nonce', () => {
    askedFor(NONCE, Date.now() - 11 * 60 * 1000);
    window.history.replaceState(null, '', `/login#google-credential=${token(NONCE)}`);
    stop = initAndroidGoogleSignIn();
    expect(takeNativeGoogleResult()).toEqual({ error: 'unexpected' });
  });
});
