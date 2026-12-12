/**
 * Whether this device holds an Ascension passkey, with no dependencies: the landing's header reads
 * it too, and it does not load the session code until it is needed.
 */
const DEVICE_KEY = 'ascension_passkey_on_device';
/** Cancellations in a row of the passkey that opened on its own, after which it stops doing so. */
const MAX_AUTO_CANCELS = 2;

/** In the access `state`: the passkey was already asked for on «Iniciar sesión», not again. */
export const PASSKEY_TRIED_STATE = 'passkeyTried';

function read(): number {
  try {
    return Number(localStorage.getItem(DEVICE_KEY));
  } catch {
    return 0;
  }
}

/**
 * This device has an Ascension passkey (it was added or used here), so the access screen can ask
 * for Face ID or the fingerprint as soon as it opens, without tapping anything.
 */
export function shouldOpenPasskeyAutomatically(): boolean {
  const value = read();
  // 1 = has a passkey; every cancellation of the automatic one adds one.
  return value > 0 && value <= MAX_AUTO_CANCELS;
}

/** The browser supports passkeys and this device already signed in with one. */
export function quickPasskeyWanted(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential === 'function' &&
    shouldOpenPasskeyAutomatically()
  );
}

/** This device already signed in or added a passkey: its button goes first. */
export function deviceHasPasskey(): boolean {
  return read() > 0;
}

export function markDeviceHasPasskey(): void {
  try {
    localStorage.setItem(DEVICE_KEY, '1');
  } catch {
    // Private mode: the button just stays in its usual place.
  }
}

/**
 * They closed the passkey that opened on its own: maybe they prefer another way in, or the passkey
 * is gone. After a few in a row it stops opening on its own until they sign in with one again.
 */
export function notePasskeyAutoCancel(): void {
  const value = read();
  if (value <= 0) return;
  try {
    localStorage.setItem(DEVICE_KEY, String(value + 1));
  } catch {
    // Nothing to remember.
  }
}
