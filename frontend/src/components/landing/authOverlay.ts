import { useLocation, type Location } from 'react-router-dom';

/**
 * Access on top of the page: the landing's «Iniciar sesión» and «Crear mi cuenta» lead to /login or
 * /registro with the page they leave in `state.background`. The address changes (it can be shared,
 * «atrás» closes it) but the page below stays mounted and does not reload. Whoever opens /login
 * directly sees the access page on its own.
 */
const AUTH_PATHS = new Set(['/login', '/registro']);

interface OverlayState {
  background?: Location;
}

/** The page under the access, if the access was opened on top of one. */
export function authBackground(location: Location): Location | undefined {
  if (!AUTH_PATHS.has(location.pathname)) return undefined;
  const background = (location.state as OverlayState | null)?.background;
  return background && !AUTH_PATHS.has(background.pathname) ? background : undefined;
}

/** State for a link to the access: opens on top of the current page (or keeps the one below). */
export function useAuthLinkState(): OverlayState {
  const location = useLocation();
  return { background: authBackground(location) ?? location };
}

/** In the access `state`: they come to ask for another password link, not to sign in. */
export const RECOVER_STATE = 'recover';
