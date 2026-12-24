import { useEffect, useState, type ReactNode } from 'react';
import { GoogleOAuthProvider } from '@react-oauth/google';
import { DEMO } from '../demo/mode';

let pending: Promise<string | null> | null = null;
let loaded: string | undefined;

/** The Google client id when it is already known: from the build, or asked for earlier. */
function knownGoogleClientId(): string | undefined {
  if (DEMO) return 'demo';
  return import.meta.env.VITE_GOOGLE_CLIENT_ID || loaded;
}

/**
 * The Google client id: from the build, or asked to the server once. A failure is not remembered,
 * so the next Google button asks again.
 */
export function loadGoogleClientId(): Promise<string | null> {
  const known = knownGoogleClientId();
  if (known) return Promise.resolve(known);
  pending ??= fetch(`${import.meta.env.VITE_API_URL || ''}/api/auth/config`, {
    signal: AbortSignal.timeout(5000),
  })
    .then((res): Promise<{ googleClientId?: string }> =>
      res.ok ? res.json() : Promise.resolve({}),
    )
    .then(({ googleClientId }) =>
      googleClientId && googleClientId !== 'CHANGE_ME' ? googleClientId : null,
    )
    .catch(() => null)
    .then((id) => {
      pending = null;
      loaded = id ?? undefined;
      return id;
    });
  return pending;
}

/**
 * Google's sign-in script only on the screens that show a Google button: it is a third party, and
 * the rest of the app (signed in, or offline) neither waits for it nor downloads it.
 * Until the client id arrives, `placeholder` holds the button's place.
 */
export function GoogleAuth({
  children,
  placeholder = null,
}: {
  children: ReactNode;
  placeholder?: ReactNode;
}) {
  const [clientId, setClientId] = useState<string | null | undefined>(knownGoogleClientId);
  /** Google's script did not arrive (a blocker, no network): its button would be there and do nothing. */
  const [scriptFailed, setScriptFailed] = useState(false);
  useEffect(() => {
    if (clientId !== undefined) return;
    let live = true;
    void loadGoogleClientId().then((id) => live && setClientId(id));
    return () => {
      live = false;
    };
  }, [clientId]);

  if (clientId === undefined) return placeholder;
  if (clientId === null || scriptFailed) {
    return (
      <div className="flex w-full flex-col items-center gap-2">
        <p role="alert" className="fam-access__error">
          No se ha podido cargar el acceso con Google. Comprueba tu conexión.
        </p>
        <button
          type="button"
          className="fam-access__btn"
          onClick={() => {
            setScriptFailed(false);
            // Known already, only the script is asked for again.
            if (clientId === null) setClientId(undefined);
          }}
        >
          Reintentar
        </button>
      </div>
    );
  }
  return (
    <GoogleOAuthProvider clientId={clientId} onScriptLoadError={() => setScriptFailed(true)}>
      {children}
    </GoogleOAuthProvider>
  );
}
