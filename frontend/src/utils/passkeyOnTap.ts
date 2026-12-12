/**
 * «Iniciar sesión» on a device that already signed in with a passkey: asks for it on that same tap.
 * Loaded apart (dynamic import) and only on those devices, so it weighs nothing on the landing.
 */
import { startPasskeyLogin, type Ceremony } from '../auth/accountAccess';

export { passkeySignIn } from '../auth/passkeySignIn';

/** A challenge lasts 5 minutes on the server: it is renewed before. */
const FRESH_MS = 4 * 60_000;
let ready: { ceremony: Ceremony; at: number } | null = null;

function prefetch(): void {
  startPasskeyLogin()
    .then((ceremony) => {
      ready = ceremony?.requestId ? { ceremony, at: Date.now() } : null;
    })
    .catch(() => {
      ready = null;
    });
}

/** Keeps a challenge ready while the button shows. Returns how to stop renewing it. */
export function preparePasskeyTap(): () => void {
  prefetch();
  const timer = setInterval(prefetch, FRESH_MS);
  return () => {
    clearInterval(timer);
    ready = null;
  };
}

/** Spends the ready challenge (if still fresh) and asks for another for the next attempt. */
export function takePasskeyTap(): Ceremony | undefined {
  const fresh = ready && Date.now() - ready.at < FRESH_MS ? ready.ceremony : undefined;
  ready = null;
  if (fresh) prefetch();
  return fresh;
}
