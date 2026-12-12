import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { startPasskeyLogin, type Ceremony } from '../auth/accountAccess';
import { passkeySignIn, type PasskeySignInArgs } from '../auth/passkeySignIn';
import { shouldOpenPasskeyAutomatically } from '../utils/passkeyDevice';
import {
  conditionalPasskeysAvailable,
  passkeysNeedTap,
  passkeysSupported,
} from '../utils/webauthn';

/**
 * The passkey opens on its own when the screen shows: the device already signed in with one and
 * the browser allows it without a tap (Safari does not: there it is offered in the keyboard and
 * with the button).
 */
function opensAutomatically(): boolean {
  return shouldOpenPasskeyAutomatically() && !passkeysNeedTap();
}

function usePasskeySignIn() {
  const { login } = useAuth();
  return useCallback((args: PasskeySignInArgs) => passkeySignIn(login, args), [login]);
}

/**
 * If this device already signed in with a passkey, asks for it as soon as the access screen shows
 * (fingerprint or PIN) without tapping anything. Once per showing: if it is closed, the usual
 * buttons remain.
 *
 * @param active the access screen is on view
 */
export function usePasskeyAutoSignIn(active: boolean) {
  const signIn = usePasskeySignIn();
  const tried = useRef(false);
  const latest = useRef(signIn);
  useEffect(() => {
    latest.current = signIn;
  });

  useEffect(() => {
    if (!active) {
      // When the access screen opens again it can be offered again.
      tried.current = false;
      return;
    }
    if (tried.current || !passkeysSupported() || !opensAutomatically()) return;
    tried.current = true;
    // Not cancelled when the screen goes: the system dialog is already the person's to close.
    void latest.current({ automatic: true });
  }, [active]);
}

/**
 * Offers the passkeys in the autofill of the email field (conditional mediation) on the devices
 * where they do not open on their own: for example, a passkey synced from another one. Returns how
 * to cancel it before asking with the button or sending the form (one request at a time).
 *
 * @param active the sign-in form is on view
 */
export function useConditionalPasskey(active: boolean): () => void {
  const signIn = usePasskeySignIn();
  const controller = useRef<AbortController | null>(null);
  const latest = useRef(signIn);
  useEffect(() => {
    latest.current = signIn;
  });

  useEffect(() => {
    if (!active || opensAutomatically()) return;
    const current = new AbortController();
    controller.current = current;
    void conditionalPasskeysAvailable().then(async (available) => {
      if (!available || current.signal.aborted) return;
      try {
        await latest.current({ conditional: true, signal: current.signal });
      } catch {
        // A passkey picked from the keyboard that fails leaves the form as it was.
      }
    });
    return () => current.abort();
  }, [active]);

  return useCallback(() => controller.current?.abort(), []);
}

/** A challenge lasts 5 minutes on the server: it is renewed before. */
const CEREMONY_FRESH_MS = 4 * 60_000;

/**
 * Keeps a server challenge ready while `active`, to ask for the passkey without waiting for the
 * network: Safari only opens Face ID if asked on the same tap. `take` spends it (one per attempt)
 * and asks for another.
 */
function usePrefetchedCeremony(active: boolean) {
  const ready = useRef<{ ceremony: Ceremony; at: number } | null>(null);
  const activeRef = useRef(active);
  useEffect(() => {
    activeRef.current = active;
  });

  const prefetch = useCallback(() => {
    void Promise.resolve()
      .then(() => startPasskeyLogin())
      .then((ceremony) => {
        ready.current = ceremony?.requestId ? { ceremony, at: Date.now() } : null;
      })
      .catch(() => {
        ready.current = null;
      });
  }, []);

  useEffect(() => {
    if (!active) return;
    prefetch();
    const timer = setInterval(prefetch, CEREMONY_FRESH_MS);
    return () => clearInterval(timer);
  }, [active, prefetch]);

  return useCallback((): Ceremony | undefined => {
    const fresh =
      ready.current && Date.now() - ready.current.at < CEREMONY_FRESH_MS
        ? ready.current.ceremony
        : undefined;
    ready.current = null;
    if (activeRef.current) prefetch();
    return fresh;
  }, [prefetch]);
}

/**
 * The passkey button: asks for the challenge as soon as it shows, so that tapping it opens Face ID
 * or the fingerprint on that same tap. While it waits, tapping it again cancels it.
 *
 * @param active the button is on view
 */
export function usePasskeyButton(active: boolean) {
  const signIn = usePasskeySignIn();
  const takeCeremony = usePrefetchedCeremony(active);
  const running = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);

  /** Resolves to whether it signed in; throws what is worth showing. */
  const start = async (): Promise<boolean> => {
    if (running.current) {
      running.current.abort(new DOMException('Cancelada', 'AbortError'));
      return false;
    }
    const ceremony = takeCeremony();
    const controller = new AbortController();
    running.current = controller;
    setBusy(true);
    try {
      return await signIn({ ceremony, signal: controller.signal });
    } finally {
      running.current = null;
      setBusy(false);
    }
  };

  return { busy, signIn: start };
}
