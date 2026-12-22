import { DEMO } from '../demo/mode';
import { appVersion } from './appVersion';

/**
 * Tells the server that the app broke, so a failure does not depend on somebody writing in. Nothing
 * that identifies the person travels: no account, no addresses, no ids and no query strings.
 */
const MAX_PER_SESSION = 5;
const seen = new Set<string>();

const clean = (text: string, max: number) =>
  text
    .replace(/[^\s@"'<>]+@[^\s@"'<>]+/g, '[correo]')
    .replace(/[?#][^\s)"']*/g, '')
    .replace(/\b[\w-]{24,}\b/g, '[id]')
    .replace(/\d{4,}/g, '[n]')
    .slice(0, max);

export function reportClientError(kind: 'render' | 'error' | 'rejection', error: unknown): void {
  if (DEMO || !import.meta.env.PROD || navigator.onLine === false) return;
  const message = clean(error instanceof Error ? error.message : String(error), 300);
  // Failed requests are the server's or the network's, and the server already logs its own.
  if ((error as { isAxiosError?: boolean } | null)?.isAxiosError) return;
  if (!message || message === 'Script error.' || message.includes('ResizeObserver')) return;
  if (seen.size >= MAX_PER_SESSION || seen.has(message)) return;
  seen.add(message);
  const stack = error instanceof Error ? clean(error.stack ?? '', 2000) : '';
  const route = window.location.pathname;
  void import('./vitals/routeTemplate')
    .then(({ routeTemplate }) =>
      fetch(`${import.meta.env.VITE_API_URL || ''}/api/client-errors`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind,
          message,
          stack,
          route: routeTemplate(route),
          version: appVersion() ?? '',
        }),
        credentials: 'omit',
        keepalive: true,
      }),
    )
    .catch(() => undefined);
}

export function watchClientErrors(): void {
  window.addEventListener('error', (event) =>
    reportClientError('error', event.error ?? event.message),
  );
  window.addEventListener('unhandledrejection', (event) =>
    reportClientError('rejection', event.reason),
  );
}
