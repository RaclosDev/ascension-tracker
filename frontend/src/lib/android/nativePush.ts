/**
 * Avisos nativos de la app de Android de Google Play.
 *
 * Dentro de la app, los avisos web los muestra Chrome, que guarda su propia copia del permiso de
 * notificaciones y no se entera de que se han activado en los ajustes del móvil hasta que se
 * reinicia. La app los muestra ella misma (Firebase Cloud Messaging), con el permiso de Android al
 * momento:
 *
 * - Al abrir la web, la app le dice en la URL cómo están los avisos (`?avisos=si|no|preguntar`) y su
 *   token de FCM (`#avisos-token=…`). La web los guarda y los quita de la URL. Si la app no trae
 *   Firebase configurado no manda nada y todo sigue como en la web (avisos de Chrome).
 * - El token solo se acepta si la carga la ha hecho la app (referrer `android-app://…`); la app
 *   borra los valores que traiga un enlace antes de poner los suyos. Así nadie puede colar su token
 *   en la cuenta de otro con un enlace.
 * - Con la sesión iniciada, el token se registra en el servidor (`/push/native-devices`) y se da de
 *   baja la suscripción web de Chrome de este móvil, para no recibir cada aviso dos veces.
 * - Para activarlos, la web abre la pantalla nativa `NativePushActivity`, que muestra el diálogo de
 *   Android o los ajustes y vuelve a la web por la app, con el estado nuevo en la URL.
 * - Al volver a la app desde los ajustes del móvil, la web pregunta a la app por el servidor si han
 *   cambiado (ver {@link recheckNativeState}).
 */
import api from '@/api/client';
import { ANDROID_PACKAGE, ANDROID_SCHEME, isAndroidApp } from './app';
import { registeredNativeToken, setRegisteredNativeToken } from './registeredDevice';

const STATE_KEY = 'ascension:avisos-nativos';
const TOKEN_KEY = 'ascension:avisos-token';
const STATE_PARAM = 'avisos';
const TOKEN_PATTERN = /^#avisos-token=([A-Za-z0-9_:-]{20,4096})$/;
const TOKEN_SHAPE = /^[A-Za-z0-9_:-]{20,4096}$/;
const RETURN_MARK = 'vuelta-avisos';

export type NativeState = 'si' | 'no' | 'preguntar';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Sin almacenamiento se queda como en la web.
  }
}

function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

function launchedByApp(): boolean {
  return document.referrer.startsWith(`android-app://${ANDROID_PACKAGE}`);
}

/**
 * Antes de pintar: guarda lo que la app cuenta en la URL sobre los avisos y lo quita de ella.
 * @return el estado de los avisos si se vuelve de la pantalla nativa que los activa; si no, null
 */
export function captureNativePushLaunch(): NativeState | null {
  const url = new URL(window.location.href);
  const state = url.searchParams.get(STATE_PARAM);
  const hash = safeDecode(url.hash);
  const token = TOKEN_PATTERN.exec(hash)?.[1] ?? null;
  const hadMark = url.searchParams.has(RETURN_MARK);
  if (state === null && token === null && !hadMark) return null;

  if (state === 'si' || state === 'no' || state === 'preguntar') write(STATE_KEY, state);
  if (token && launchedByApp()) write(TOKEN_KEY, token);

  url.searchParams.delete(STATE_PARAM);
  url.searchParams.delete(RETURN_MARK);
  if (TOKEN_PATTERN.test(hash)) url.hash = '';
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  return hadMark && read(STATE_KEY) !== null ? nativeState() : null;
}

/** Si esta app de Android muestra los avisos ella misma (y no Chrome). */
export function nativePushActive(): boolean {
  return isAndroidApp() && read(STATE_KEY) !== null && nativeToken() !== null;
}

export function nativeState(): NativeState {
  const state = read(STATE_KEY);
  return state === 'si' || state === 'no' ? state : 'preguntar';
}

export function nativeToken(): string | null {
  const token = read(TOKEN_KEY);
  return token && TOKEN_SHAPE.test(token) ? token : null;
}

let serverSupport: Promise<boolean> | null = null;

/** Si el servidor tiene configurado el envío por FCM (si no, se siguen usando los avisos de Chrome). */
function serverSupportsNativePush(): Promise<boolean> {
  serverSupport ??= api
    .get<{ nativePush?: boolean }>('/push/vapid-key')
    .then(({ data }) => data?.nativePush === true)
    .catch(() => {
      serverSupport = null;
      return false;
    });
  return serverSupport;
}

/** Si los avisos de este dispositivo van por la app de Android (FCM) en vez de por Chrome. */
export async function nativePushUsable(): Promise<boolean> {
  return nativePushActive() && (await serverSupportsNativePush());
}

/**
 * Abre la pantalla nativa que activa los avisos (diálogo de Android o ajustes). Al terminar, la app
 * vuelve a cargar esta página con el estado nuevo. Tiene que llamarse desde un toque.
 */
export function startNativePush(): void {
  const here = new URL(window.location.href);
  here.searchParams.delete(RETURN_MARK);
  const back = new URL(here.pathname + here.search, window.location.origin);
  // Una URL distinta de la abierta, para que la app la cargue de verdad al volver.
  back.searchParams.set(RETURN_MARK, Date.now().toString(36));
  const query = new URLSearchParams({ return: back.pathname + back.search });
  const fallback = `${window.location.origin}${here.pathname}${here.search}`;
  window.location.assign(
    `intent://avisos-nativos?${query.toString()}#Intent;scheme=${ANDROID_SCHEME};package=${ANDROID_PACKAGE};` +
      `S.browser_fallback_url=${encodeURIComponent(fallback)};end`,
  );
}

/**
 * Con los avisos activados en el móvil, registra su token en el servidor (si no lo estaba ya) y da de
 * baja la suscripción web de Chrome, que repetiría cada aviso. Requiere sesión.
 * @return si este móvil queda registrado
 */
export async function syncNativeDevice(): Promise<boolean> {
  const token = nativeToken();
  if (nativeState() !== 'si' || !token) return false;
  if (registeredNativeToken() !== token) {
    await api.post('/push/native-devices', { token });
    setRegisteredNativeToken(token);
  }
  await dropChromeSubscription();
  return true;
}

/** Deja de enviar avisos a este móvil (botón «Desactivar en este dispositivo»). */
export async function unregisterNativeDevice(): Promise<void> {
  const token = nativeToken();
  if (!token) return;
  await api.delete('/push/native-devices', { data: { token } });
  setRegisteredNativeToken(null);
}

async function dropChromeSubscription(): Promise<void> {
  try {
    if (!('serviceWorker' in navigator)) return;
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager?.getSubscription();
    if (!subscription) return;
    const endpoint = subscription.endpoint;
    await subscription.unsubscribe();
    await api.post('/push/unsubscribe', { endpoint }).catch(() => undefined);
  } catch {
    // Si no se puede, como mucho llegará algún aviso repetido hasta que el servidor la descarte.
  }
}

/** Evento de `window` cuando cambia el estado de los avisos de la app. */
export const NATIVE_PUSH_CHANGED = 'ascension:avisos-nativos';

const PROBE_INTERVAL_MS = 600;
const PROBE_ATTEMPTS = 8;
const PROBE_MIN_GAP_MS = 5_000;
let lastProbe = 0;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Al volver a la app, el código nativo no se ejecuta (se reanuda la ventana de Chrome) y la web no
 * sabe si se han cambiado los avisos en los ajustes del móvil. Se lo pregunta a la app a través del
 * servidor, con un mensaje silencioso de FCM, y si ha cambiado lo guarda y avisa con
 * {@link NATIVE_PUSH_CHANGED}. Requiere sesión y el móvil registrado.
 */
export async function recheckNativeState(): Promise<void> {
  const token = nativeToken();
  if (!nativePushActive() || !token || registeredNativeToken() !== token) return;
  if (Date.now() - lastProbe < PROBE_MIN_GAP_MS) return;
  lastProbe = Date.now();
  const { data } = await api.post<{ probe: string }>('/push/native-devices/probes', { token });
  for (let attempt = 0; attempt < PROBE_ATTEMPTS; attempt++) {
    await sleep(PROBE_INTERVAL_MS);
    const { data: answer } = await api.get<{ enabled: boolean | null }>(
      `/push/native-devices/probes/${encodeURIComponent(data.probe)}`,
    );
    if (answer.enabled === null || answer.enabled === undefined) continue;
    const current = nativeState();
    const next: NativeState = answer.enabled ? 'si' : current === 'si' ? 'no' : current;
    if (next !== current) {
      write(STATE_KEY, next);
      window.dispatchEvent(new Event(NATIVE_PUSH_CHANGED));
    }
    return;
  }
}

/** Comprueba los avisos de la app cada vez que se vuelve a ella. */
export function installNativePushRecheck(): void {
  const recheck = () => {
    if (document.visibilityState === 'visible') void recheckNativeState().catch(() => undefined);
  };
  document.addEventListener('visibilitychange', recheck);
  window.addEventListener('focus', recheck);
}
