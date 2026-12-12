/**
 * Signing in with a passkey from any screen (the access card, the header's «Iniciar sesión» or the
 * autofill of the email field), with what every way in shares: the device is marked as having a
 * passkey and the offer to add one is not shown again.
 */
import { signInWithPasskey, type PasskeyLoginOptions } from './accountAccess';
import { markPasskeyPromptAnswered } from '../utils/passkeyPrompt';
import { markDeviceHasPasskey, notePasskeyAutoCancel } from '../utils/passkeyDevice';
import { isPasskeyCancel } from '../utils/webauthn';

export interface PasskeySignInArgs extends PasskeyLoginOptions {
  /** The app opened it on its own: a cancellation counts towards not opening it again. */
  automatic?: boolean;
}

/**
 * Signs in with a passkey and opens the session with `login`. Resolves to whether it signed in;
 * closing the system dialog is not an error. Other failures are thrown unless it was automatic.
 */
export async function passkeySignIn(
  login: (token: string) => Promise<void>,
  { automatic = false, ...options }: PasskeySignInArgs = {},
): Promise<boolean> {
  try {
    const token = await signInWithPasskey(options);
    // This device already holds a passkey: no offer to add one, and next time it opens on its own.
    markPasskeyPromptAnswered(tokenEmail(token));
    markDeviceHasPasskey();
    await login(token);
    return true;
  } catch (error) {
    if (isPasskeyCancel(error) || options.signal?.aborted) {
      if (automatic) notePasskeyAutoCancel();
      return false;
    }
    if (automatic) return false;
    throw error;
  }
}

function tokenEmail(token: string): string | null {
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as {
      email?: unknown;
    };
    return typeof payload.email === 'string' ? payload.email : null;
  } catch {
    return null;
  }
}
