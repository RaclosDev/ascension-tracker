/** Where the person was when their session ended on its own, to say so and take them back there. */
const KEY = 'ascension_session_expired';

interface Expired {
  email: string;
  path: string;
}

export function noteSessionExpired(email: string, path: string): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ email, path }));
  } catch {
    // Without storage they come back to the home screen.
  }
}

export function readSessionExpired(): Expired | null {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
    if (!value || typeof value !== 'object' || !('email' in value) || !('path' in value))
      return null;
    const { email, path } = value;
    if (typeof email !== 'string' || typeof path !== 'string') return null;
    return /^\/(?![/\\])/.test(path) ? { email, path } : null;
  } catch {
    return null;
  }
}

export function clearSessionExpired(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was stored.
  }
}
