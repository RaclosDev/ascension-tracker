/**
 * «Continuar con Google» nativo de la app de Google Play.
 *
 * Dentro de la app, el botón de Google de la web abre una ventana de accounts.google.com en los
 * móviles donde Chrome no ofrece su hoja de cuentas. La app trae su propia pantalla nativa
 * (`android/native-login/GoogleSignInActivity.java`) con el selector de cuentas de Android:
 *
 * 1. La web la abre con un `intent:` que lleva un nonce aleatorio y la ruta a la que volver.
 * 2. La pantalla pide el ID token para el cliente OAuth de la web (el backend lo valida como
 *    siempre) y reabre la app en esa ruta con `#google-credential=…` o `#google-error=…`.
 * 3. La web lo saca de la URL antes de nada (no queda en el historial ni llega a ningún servidor),
 *    comprueba que el token lleva su nonce y entra con él.
 *
 * Solo las versiones de la app que traen esa pantalla abren la web con `?login=nativo`. Si aun así
 * no está, Chrome vuelve con `#google-error=unavailable` y se ofrece el botón de Google de la web.
 */
import { ANDROID_PACKAGE, ANDROID_SCHEME, isAndroidApp } from './app';

const SUPPORT_KEY = 'ascension:android-native-login';
const NONCE_KEY = 'ascension:android-google-nonce';
const NONCE_TTL_MS = 10 * 60 * 1000;
const RESULT_PATTERN = /^#google-(credential|error)=([^&]*)(?:&detail=([^&]*))?$/;
const MAX_DETAIL_LENGTH = 200;
/**
 * Marca de un solo uso en la ruta de vuelta: hace que la vuelta sea una URL distinta de la página
 * abierta y la app la cargue de verdad, en vez de quedarse en la misma página sin enterarse.
 */
const RETURN_MARK = 'vuelta';

export type NativeGoogleResult =
  { credential: string } | { error: 'failed' | 'unavailable' | 'unexpected'; detail?: string };

let pending: NativeGoogleResult | null = null;
const listeners = new Set<() => void>();

function base64UrlDecode(text: string): string {
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
  return atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
}

/** Nonce que lleva el token, sin comprobar la firma: eso lo hace el backend. */
function tokenNonce(token: string): string | undefined {
  try {
    const payload = JSON.parse(base64UrlDecode(token.split('.')[1] ?? '')) as { nonce?: unknown };
    return typeof payload.nonce === 'string' ? payload.nonce : undefined;
  } catch {
    return undefined;
  }
}

/** El nonce de la última petición, de un solo uso. */
function takeNonce(): string | undefined {
  try {
    const raw = localStorage.getItem(NONCE_KEY);
    localStorage.removeItem(NONCE_KEY);
    if (!raw) return undefined;
    const { nonce, at } = JSON.parse(raw) as { nonce?: unknown; at?: unknown };
    if (typeof nonce !== 'string' || typeof at !== 'number') return undefined;
    return Date.now() - at < NONCE_TTL_MS ? nonce : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Tipo y mensaje del error de Android (p. ej. «TYPE_NO_CREDENTIAL: …»), solo como texto y corto:
 * se enseña tal cual para que un fallo de configuración no quede escondido.
 */
function decodeDetail(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  try {
    const text = decodeURIComponent(raw)
      .replace(/\p{Cc}/gu, ' ')
      .trim();
    return text ? text.slice(0, MAX_DETAIL_LENGTH) : undefined;
  } catch {
    return undefined;
  }
}

/** La ruta actual sin la marca de vuelta. */
function withoutReturnMark(): string {
  const query = new URLSearchParams(window.location.search);
  query.delete(RETURN_MARK);
  const search = query.toString();
  return window.location.pathname + (search ? `?${search}` : '');
}

/**
 * Saca de la URL el resultado de la pantalla nativa, si lo trae, y lo deja para la pantalla de
 * acceso. Un token que no lleva el nonce que pidió esta app se descarta: así nadie puede meter a
 * otro en su cuenta con un enlace.
 */
function captureResult(): void {
  const match = RESULT_PATTERN.exec(window.location.hash);
  if (!match) return;
  window.history.replaceState(window.history.state, '', withoutReturnMark());

  const [, kind, value, rawDetail] = match;
  const expectedNonce = takeNonce();
  if (kind === 'error') {
    const detail = decodeDetail(rawDetail);
    pending = {
      error: value === 'unavailable' ? 'unavailable' : 'failed',
      ...(detail ? { detail } : {}),
    };
  } else {
    let credential = '';
    try {
      credential = decodeURIComponent(value);
    } catch {
      // Se trata como un token que no es nuestro.
    }
    pending =
      credential && expectedNonce && tokenNonce(credential) === expectedNonce
        ? { credential }
        : { error: 'unexpected' };
  }
  listeners.forEach((listener) => listener());
}

/**
 * Antes de pintar: recuerda si esta versión de la app trae el acceso nativo y recoge su resultado.
 * Si la app ya está abierta, Chrome solo cambia el fragmento: también se escucha `hashchange`.
 * Devuelve cómo dejar de escucharlo.
 */
export function initAndroidGoogleSignIn(): () => void {
  try {
    if (new URLSearchParams(window.location.search).get('login') === 'nativo') {
      localStorage.setItem(SUPPORT_KEY, '1');
    }
  } catch {
    // Sin almacenamiento se queda el botón de la web.
  }
  if (
    !RESULT_PATTERN.test(window.location.hash) &&
    new URLSearchParams(window.location.search).has(RETURN_MARK)
  ) {
    window.history.replaceState(
      window.history.state,
      '',
      withoutReturnMark() + window.location.hash,
    );
  }
  captureResult();
  window.addEventListener('hashchange', captureResult);
  return () => window.removeEventListener('hashchange', captureResult);
}

/** Si «Continuar con Google» debe abrir el selector de cuentas nativo de la app. */
export function nativeGoogleSignInAvailable(): boolean {
  try {
    return isAndroidApp() && localStorage.getItem(SUPPORT_KEY) === '1';
  } catch {
    return false;
  }
}

/** Devuelve (una sola vez) el resultado de la pantalla nativa que haya llegado. */
export function takeNativeGoogleResult(): NativeGoogleResult | null {
  const result = pending;
  pending = null;
  return result;
}

/** Avisa cuando llega un resultado de la pantalla nativa. Devuelve cómo dejar de escuchar. */
export function onNativeGoogleResult(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function randomNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/** URL `intent:` que abre la pantalla nativa y vuelve a la página actual. */
export function nativeGoogleSignInUrl(nonce: string): string {
  const here = withoutReturnMark();
  const fallback = `${window.location.origin}${here}#google-error=unavailable`;
  const back = new URL(here, window.location.origin);
  back.searchParams.set(RETURN_MARK, nonce.slice(0, 8));
  const query = new URLSearchParams({ nonce, return: back.pathname + back.search });
  return (
    `intent://google?${query.toString()}#Intent;scheme=${ANDROID_SCHEME};package=${ANDROID_PACKAGE};` +
    `S.browser_fallback_url=${encodeURIComponent(fallback)};end`
  );
}

/** Abre el selector de cuentas nativo. Tiene que llamarse desde un toque. */
export function startNativeGoogleSignIn(): void {
  const nonce = randomNonce();
  try {
    localStorage.setItem(NONCE_KEY, JSON.stringify({ nonce, at: Date.now() }));
  } catch {
    // Sin almacenamiento el token que vuelva se descartará.
  }
  window.location.assign(nativeGoogleSignInUrl(nonce));
}
