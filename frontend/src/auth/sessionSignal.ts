import { DEMO } from '../demo/mode';
import { LEGAL_DOCS } from '../lib/legal/docs';

/**
 * El servidor deja, junto a la cookie de sesión (HttpOnly), otra que el navegador sí puede leer:
 * `ascension_session=1`. No lleva datos ni sirve para entrar; solo dice «aquí hubo sesión», y caduca
 * y se borra a la vez que la de verdad (RefreshCookies.java).
 *
 * Con ella, las páginas públicas no llaman a /auth/refresh en cada visita de quien nunca ha entrado,
 * que el servidor registraba como «Refresh token missing».
 */
const SIGNAL = 'ascension_session';
const CACHED_USER_KEY = 'ascension_cached_user';

const LEGAL_ENTRIES = new Set(LEGAL_DOCS.map((doc) => `/${doc}`));
const PUBLIC_ENTRIES = new Set([
  '/',
  '/index.html',
  '/entrenadores',
  '/login',
  '/registro',
  ...LEGAL_ENTRIES,
]);

// Vuelta de entrar con Google por redirección: la sesión acaba de crearse aunque aún no haya señal
// (por ejemplo, si el servidor todavía no la emite). Se lee al cargar, antes de que
// acceptRedirectSignIn quite el parámetro de la URL.
const returningFromSignIn =
  typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('signedIn');

export function hasSessionSignal(): boolean {
  if (returningFromSignIn) return true;
  if (typeof document !== 'undefined' && document.cookie) {
    if (document.cookie.split(';').some((part) => part.trim() === `${SIGNAL}=1`)) return true;
  }
  // Sesiones abiertas antes de que existiera la señal, o navegadores que no dejan leer la cookie:
  // el perfil guardado de la última sesión también vale.
  try {
    return localStorage.getItem(CACHED_USER_KEY) !== null;
  } catch {
    return false;
  }
}

/** Al cerrar sesión en este navegador: la señal se va aunque el servidor no conteste. */
export function clearSessionSignal(): void {
  if (DEMO || typeof document === 'undefined') return;
  document.cookie = `${SIGNAL}=; Path=/; Max-Age=0; SameSite=Lax`;
}

const trimSlash = (pathname: string) =>
  pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;

/** Los textos legales: se ven igual con sesión y sin ella. */
export const isLegalEntry = (pathname: string): boolean => LEGAL_ENTRIES.has(trimSlash(pathname));

/** Direcciones de la app: sin sesión llevan a la puerta. Van por su primer tramo. */
const APP_ENTRIES = new Set([
  'dashboard',
  'tracking',
  'nutrition',
  'workout',
  'utilities',
  'settings',
  'entrenador',
  'admin',
  'checkin',
  'invitacion',
  'restablecer-contrasena',
  'verificar-email',
  'demo',
]);

/** Una dirección que no es de la web ni de la app: con sesión o sin ella, no existe. */
export const isUnknownEntry = (pathname: string): boolean =>
  !DEMO &&
  !PUBLIC_ENTRIES.has(trimSlash(pathname)) &&
  !APP_ENTRIES.has(pathname.split('/')[1].toLowerCase());

/** Páginas que se pueden ver sin sesión: en ellas, sin señal, no se intenta recuperar ninguna. */
export function isPublicEntry(pathname: string): boolean {
  // La demo entra sola con su sesión de ejemplo: ahí no se ahorra nada.
  if (DEMO) return false;
  return PUBLIC_ENTRIES.has(trimSlash(pathname));
}
