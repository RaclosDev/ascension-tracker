/**
 * Detecta si la web se abre dentro de la app de Android de Google Play (una Trusted Web Activity).
 *
 * Google Play exige su propio sistema de cobro para pagos digitales dentro de la app, así que ahí
 * no se muestran los precios de los planes de entrenador ni cómo pagarlos. La app abre
 * `/?app=android` y Chrome pone `android-app://<paquete>` como referrer, pero solo en la primera
 * carga: se guarda en `sessionStorage` para el resto de la visita.
 *
 * Una ventana nueva de la app (al tocar un aviso) no trae ninguna de las dos señales. Por eso
 * también se recuerda en `localStorage`, que la app comparte con Chrome, y solo cuenta si la página
 * va a pantalla completa (`display-mode: standalone`) en Android: una pestaña normal de Chrome no lo
 * cumple. La única ventana que se confunde es la de la web instalada desde Chrome en el mismo móvil,
 * donde tampoco sobra quitar los pagos.
 */
export const ANDROID_PACKAGE = 'es.raclos.ascension.twa';
/** Esquema de las pantallas nativas de la app (acceso con Google y avisos). */
export const ANDROID_SCHEME = 'ascension-auth';
const STORAGE_KEY = 'ascension:android-app';
const VERSION_KEY = 'ascension:android-app-version';

/**
 * Última versión de la app (versionCode) aprobada en Google Play. Se sube al publicar cada versión,
 * cuando Google la aprueba: las que estén por debajo verán el aviso para actualizar.
 */
export const LATEST_ANDROID_VERSION = 1;

function launchedAsStandalone(): boolean {
  return (
    /Android/i.test(navigator.userAgent) &&
    Boolean(window.matchMedia?.('(display-mode: standalone)').matches)
  );
}

/** Antes de pintar: apunta si la página la ha abierto la app y con qué versión. */
export function rememberAndroidApp(): void {
  try {
    const query = new URLSearchParams(window.location.search);
    const fromQuery = query.get('app') === 'android';
    const fromReferrer = document.referrer.startsWith(`android-app://${ANDROID_PACKAGE}`);
    if (fromQuery || fromReferrer) {
      sessionStorage.setItem(STORAGE_KEY, '1');
      localStorage.setItem(STORAGE_KEY, '1');
    }
    // La app abre la web con su número de versión (versionCode).
    const version = Number(query.get('version'));
    if (fromQuery && Number.isInteger(version) && version > 0) {
      localStorage.setItem(VERSION_KEY, String(version));
    }
    if (fromQuery) {
      // Las marcas de la app no deben quedarse en la barra ni en los enlaces que se compartan.
      query.delete('app');
      query.delete('version');
      query.delete('login');
      const search = query.toString();
      window.history.replaceState(
        window.history.state,
        '',
        window.location.pathname + (search ? `?${search}` : '') + window.location.hash,
      );
    }
  } catch {
    // Sin almacenamiento (modo privado estricto) se queda como en la web.
  }
}

export function isAndroidApp(): boolean {
  try {
    if (sessionStorage.getItem(STORAGE_KEY) === '1') return true;
    return localStorage.getItem(STORAGE_KEY) === '1' && launchedAsStandalone();
  } catch {
    return false;
  }
}

/** Versión de la app instalada (versionCode), o `null` si no se sabe. */
export function androidAppVersion(): number | null {
  try {
    const version = Number(localStorage.getItem(VERSION_KEY));
    return Number.isInteger(version) && version > 0 ? version : null;
  } catch {
    return null;
  }
}

/** Si la app instalada es más antigua que la última publicada en Google Play. */
export function androidAppOutdated(): boolean {
  if (!isAndroidApp()) return false;
  const version = androidAppVersion();
  return version !== null && version < LATEST_ANDROID_VERSION;
}

/** Abre la ficha de Ascension en la app de Google Play (o en la web de Play si no está). */
export function openAndroidStoreListing(): void {
  const web = `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE}`;
  window.location.assign(
    `intent://details?id=${ANDROID_PACKAGE}#Intent;scheme=market;package=com.android.vending;` +
      `S.browser_fallback_url=${encodeURIComponent(web)};end`,
  );
}

const REPORTED_KEY = 'ascension:android-app-version-enviada';

/**
 * Con la sesión iniciada en la app, apunta en la cuenta qué versión de la app usa, para saber quién
 * la tiene y quién no la ha actualizado. Una vez por visita, cuenta y versión.
 */
export function reportAndroidAppVersion(
  account: string,
  send: (version: number) => Promise<unknown>,
): void {
  const version = androidAppVersion();
  if (!isAndroidApp() || version === null) return;
  const mark = `${account}:${version}`;
  try {
    if (sessionStorage.getItem(REPORTED_KEY) === mark) return;
    sessionStorage.setItem(REPORTED_KEY, mark);
  } catch {
    return;
  }
  void send(version).catch(() => {
    try {
      sessionStorage.removeItem(REPORTED_KEY);
    } catch {
      // Se volverá a intentar en la próxima visita.
    }
  });
}
