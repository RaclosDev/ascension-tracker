import { PENDING_WRITES } from '../lib/pendingWrites';
import { releasePushDeviceOnLogout } from '@/lib/workout/notifications';
import {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  useCallback,
  ReactNode,
} from 'react';
import { googleLogout } from '@react-oauth/google';
import { jwtDecode } from 'jwt-decode';
import { DEMO } from '../demo/mode';
import { useQueryClient } from '@tanstack/react-query';
import api, {
  isTokenValid,
  memoryToken,
  setMemoryToken,
  refreshAccessToken,
  authBroadcast,
  logoutSession,
  closeAllSessions,
  invalidateAuthSession,
  joinNewSession,
} from '../api/client';
import { switchWorkoutAccount, getWorkoutAccount } from '@/lib/workout/account';
import { registerLegacyWorkoutOwner } from '@/lib/workout/storage';
import {
  acceptRedirectSignIn,
  clearSessionLogoutPending,
  holdSessionLogout,
  isSessionLogoutPending,
  LOGOUT_KEY,
  markSessionLogoutPending,
  releaseSessionLogout,
} from '@/auth/sessionBoundary';
import { clearIdempotencyIntents } from '@/api/idempotency';
import { forgetLastSeen, opensOnLastSeen, restoreLastSeen } from '@/lib/lastSeen';
import { clearSessionDrafts } from '@/lib/sessionDrafts';
import { noteSessionExpired } from '@/auth/sessionExpired';
import {
  clearSessionSignal,
  hasSessionSignal,
  isPublicEntry,
  isUnknownEntry,
} from '@/auth/sessionSignal';

export interface User {
  email: string;
  name: string;
  picture?: string;
}

export interface AuthContextType {
  token: string | null;
  user: User | null;
  login: (jwtToken: string) => Promise<void>;
  logout: () => Promise<void>;
  /** Rejects, still signed in, when the server has not closed them. */
  logoutEverywhere: () => Promise<void>;
  updateToken: (newToken: string) => Promise<void>;
  isReady: boolean;
}

const AuthContext = createContext<AuthContextType | null>(null);

export const purgeAllCaches = async () => {
  if (typeof window !== 'undefined' && 'caches' in window && window.caches) {
    try {
      const cacheNames = await window.caches.keys();
      // Preserve workbox precache to keep PWA offline app shell intact. The only runtime cache with
      // account data is the food search one (sw.ts); there is no 'api-cache'.
      const runtimeCaches = cacheNames.filter((name) => name === 'food-search-cache');
      await Promise.all(runtimeCaches.map((name) => window.caches.delete(name)));
    } catch {
      // ignore
    }
  }
};

const CACHED_USER_KEY = 'ascension_cached_user';
/** The first tries come soon: a slow start is usually a slow answer, not a missing network. */
const OFFLINE_RETRY_MS = [2_000, 5_000, 15_000];
/** With a saved profile, how long the start waits for the server before opening with what is here. */
const BOOT_WAIT_MS = 2_500;

class SlowBoot extends Error {}

/** Whose data is on screen or about to be: the account in use or, while the app opens, the saved profile. */
const isOtherAccount = (email?: string) => {
  const current = getWorkoutAccount() ?? getCachedUser()?.email.trim().toLowerCase() ?? null;
  return current !== email?.trim().toLowerCase();
};

const clearLocalSessionData = async () => {
  clearSessionSignal();
  clearSessionDrafts();
  clearIdempotencyIntents();
  await switchWorkoutAccount(null);
  for (const kind of ['localStorage', 'sessionStorage'] as const) {
    try {
      const storage = window[kind];
      const preserved = new Set([
        'ascension_logout_pending',
        'ascension_workout_legacy_owner',
        'ascension_custom_color',
        'ascension_theme',
        'ascension_color_mode',
        'ascension_push_paused',
      ]);
      for (const key of Object.keys(storage)) {
        // Written down and still to be sent: it waits for its account, like an unfinished workout.
        if (key.startsWith(PENDING_WRITES)) continue;
        if ((key.startsWith('ascension_') || key.startsWith('ascension:')) && !preserved.has(key))
          storage.removeItem(key);
      }
    } catch {
      /* Continue clearing remaining stores when one storage is blocked. */
    }
  }
  await forgetLastSeen();
  await purgeAllCaches();
};

const emailOf = (token: string | null) => {
  try {
    return token ? jwtDecode<{ email?: string }>(token).email : undefined;
  } catch {
    return undefined;
  }
};

export const getCachedUser = (): User | null => {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(CACHED_USER_KEY);
    const value: unknown = raw ? JSON.parse(raw) : null;
    if (
      !value ||
      typeof value !== 'object' ||
      !('email' in value) ||
      !('name' in value) ||
      typeof value.email !== 'string' ||
      !value.email.trim() ||
      typeof value.name !== 'string' ||
      ('picture' in value && value.picture != null && typeof value.picture !== 'string')
    )
      return null;
    return {
      email: value.email,
      name: value.name,
      ...('picture' in value && typeof value.picture === 'string'
        ? { picture: value.picture }
        : {}),
    };
  } catch {
    return null;
  }
};

const setCachedUser = (user: User | null) => {
  if (typeof window === 'undefined') return;
  try {
    if (user) {
      localStorage.setItem(CACHED_USER_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(CACHED_USER_KEY);
    }
  } catch {
    // ignore storage write errors
  }
};

// Before the router and the provider read the URL or the pending logout.
acceptRedirectSignIn();

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const activationRevision = useRef(0);
  const cleanupInFlight = useRef<Promise<void> | null>(null);
  // No access token survives a reload; initAuth gets a fresh one from the refresh cookie.
  const getInitialSession = (): { token: string | null; user: User | null } => {
    const cachedUser = getCachedUser();
    registerLegacyWorkoutOwner(cachedUser?.email ?? null);
    return { token: null, user: isSessionLogoutPending() ? null : cachedUser };
  };

  const [initialSession] = useState(getInitialSession);
  const [token, setToken] = useState<string | null>(initialSession.token);
  const [user, setUser] = useState<User | null>(initialSession.user);
  const [isReady, setIsReady] = useState(initialSession.token !== null);

  const beginSessionCleanup = useCallback((serverLogout?: Promise<unknown>) => {
    setIsReady(false);
    const revision = activationRevision.current;
    const previous = cleanupInFlight.current ?? Promise.resolve();
    const pending = previous
      .then(clearLocalSessionData)
      .then(() => serverLogout)
      .then(() => {});
    cleanupInFlight.current = pending;
    void pending.then(
      () => {
        if (cleanupInFlight.current === pending) cleanupInFlight.current = null;
        if (activationRevision.current === revision) setIsReady(true);
      },
      () => {
        // Keep the account gate closed if an unexpected cleanup failure occurs.
        if (cleanupInFlight.current === pending) cleanupInFlight.current = null;
      },
    );
    return pending;
  }, []);

  // On mount: proactively attempt to refresh to get an access token in memory via HttpOnly cookie
  useEffect(() => {
    let cancelled = false;

    async function initAuth() {
      if (isSessionLogoutPending()) {
        await beginSessionCleanup();
        return;
      }
      // Query any active peer tabs for a live session over BroadcastChannel
      if (authBroadcast) {
        try {
          authBroadcast.postMessage({ type: 'REQUEST_SESSION' });
        } catch {
          // ignore
        }
      }
      // A public page opened by someone with no session here: nothing to refresh. The landing shows
      // at once and the server is not asked for a cookie that does not exist. A peer tab that does
      // have a session still answers REQUEST_SESSION above.
      const { pathname } = window.location;
      if (!hasSessionSignal() && (isPublicEntry(pathname) || isUnknownEntry(pathname))) {
        if (!cancelled && !isSessionLogoutPending()) setIsReady(true);
        return;
      }

      const maxRetries = 3;

      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        if (cancelled) return;
        try {
          // With bad coverage the request hangs: the app opens with the saved profile and the refresh,
          // still on its way, puts the session in place when it arrives (token_refresh, auth_failed).
          const refresh = refreshAccessToken();
          // With what this account last saw at hand there is nothing to wait for: the screen is drawn on
          // it and its requests, held by the client, leave as soon as the session is back.
          const known = attempt === 0 ? getCachedUser() : null;
          const ready =
            !!known &&
            opensOnLastSeen(window.location.pathname) &&
            (await restoreLastSeen(queryClient, known.email));
          if (cancelled || isSessionLogoutPending()) return;
          const freshToken = getCachedUser()
            ? await Promise.race([
                refresh,
                new Promise<never>((_, reject) => {
                  window.setTimeout(() => reject(new SlowBoot()), ready ? 0 : BOOT_WAIT_MS);
                }),
              ])
            : await refresh;

          if (freshToken && !cancelled) {
            try {
              const payload = jwtDecode<Record<string, unknown>>(freshToken);
              const u: User = {
                email: payload.email as string,
                name: payload.name as string,
                picture: payload.picture as string,
              };
              const revision = ++activationRevision.current;
              await switchWorkoutAccount(u.email);
              if (cancelled || revision !== activationRevision.current || isSessionLogoutPending())
                return;
              setToken(freshToken);
              setUser(u);
              setCachedUser(u);
            } catch {
              setUser(null);
            }
          } else if (!cancelled && !initialSession.user) {
            setToken(null);
            setUser(null);
            setCachedUser(null);
          }
          break;
        } catch (err: unknown) {
          // A 4xx (expired or revoked session) is the server's final answer: retrying it only kept the
          // landing blank for 7 s. Only network errors, 5xx, 408 and 429 are worth another try.
          const status = (err as { response?: { status?: number } })?.response?.status;
          const definitive =
            !!status && status >= 400 && status < 500 && status !== 408 && status !== 429;
          // Con el perfil guardado no hace falta esperar a los reintentos: se entra ya con lo que hay en el
          // dispositivo y la sesión se sigue recuperando por detrás.
          const offlineNow = getCachedUser() !== null;
          if (attempt === maxRetries || definitive || offlineNow) {
            if (!cancelled) {
              const cachedUser = getCachedUser();
              const axiosErr = err as { response?: { status?: number } };
              const isNetworkOrServerError =
                !axiosErr?.response ||
                (Boolean(axiosErr.response.status) && axiosErr.response.status! >= 500);
              const isOffline =
                (typeof navigator !== 'undefined' && !navigator.onLine) || isNetworkOrServerError;

              if (cachedUser && isOffline) {
                // Offline, or the backend is down or redeploying: enter offline PWA mode with the cached profile.
                const revision = ++activationRevision.current;
                await switchWorkoutAccount(cachedUser.email);
                if (
                  cancelled ||
                  revision !== activationRevision.current ||
                  isSessionLogoutPending()
                )
                  return;
                setUser(cachedUser);
                // The session may have come back while the account was being set up: taken as it is.
                if (isTokenValid(memoryToken) && emailOf(memoryToken) === cachedUser.email)
                  setToken(memoryToken);
                else {
                  setToken('offline-session');
                  scheduleRecovery();
                }
              } else if (!initialSession.user) {
                setMemoryToken(null);
                delete api.defaults.headers.common['Authorization'];
                setToken(null);
                setUser(null);
              }
            }
            break;
          } else {
            await new Promise((r) => setTimeout(r, 1000 * Math.pow(2, attempt)));
          }
        }
      }

      if (!cancelled && !isSessionLogoutPending()) setIsReady(true);
    }

    // En modo sin conexión se vuelve a probar cada poco: con mala cobertura el navegador no siempre
    // avisa (`online`) y la app se quedaba sin datos hasta cerrarla.
    let recovery: number | undefined;
    let tries = 0;
    const scheduleRecovery = () => {
      window.clearTimeout(recovery);
      recovery = window.setTimeout(
        () => {
          void handleOnline().then((recovered) => {
            if (!recovered && !cancelled) scheduleRecovery();
          });
        },
        OFFLINE_RETRY_MS[Math.min(tries++, OFFLINE_RETRY_MS.length - 1)],
      );
    };

    const handleOnline = async (): Promise<boolean> => {
      if (!hasSessionSignal()) return true;
      try {
        const freshToken = await refreshAccessToken();
        if (freshToken && !cancelled) {
          const payload = jwtDecode<{ email: string }>(freshToken);
          const revision = ++activationRevision.current;
          if (isOtherAccount(payload.email)) {
            setIsReady(false);
            queryClient.clear();
            void forgetLastSeen();
          }
          await switchWorkoutAccount(payload.email);
          if (cancelled || revision !== activationRevision.current || isSessionLogoutPending())
            return true;
          window.clearTimeout(recovery);
          setToken(freshToken);
          setIsReady(true);
        }
        return true;
      } catch (error) {
        // Still recovering network; a 4xx is the server's final answer.
        const status = (error as { response?: { status?: number } })?.response?.status;
        return !!status && status >= 400 && status < 500 && status !== 408 && status !== 429;
      }
    };

    void initAuth();

    const onOnline = () => void handleOnline();
    window.addEventListener('online', onOnline);

    return () => {
      cancelled = true;
      window.clearTimeout(recovery);
      window.removeEventListener('online', onOnline);
    };
  }, [initialSession.user, queryClient, beginSessionCleanup]);

  // The session is back: what the screens could not load meanwhile is asked for again.
  const previousToken = useRef(token);
  useEffect(() => {
    if (previousToken.current === 'offline-session' && token && token !== 'offline-session')
      // What is already on its way waited for the session: it is not asked for twice.
      void queryClient.invalidateQueries(undefined, { cancelRefetch: false });
    previousToken.current = token;
  }, [token, queryClient]);

  useEffect(() => {
    if (token) {
      // The session may arrive between drawing with the saved profile and this effect: it stays, and
      // token_refresh, already on its way, puts it here. Written over, every request was cancelled and
      // only left again a second later.
      if (token !== 'offline-session' || !isTokenValid(memoryToken)) setMemoryToken(token);
      if (token !== 'offline-session') {
        api.defaults.headers.common['Authorization'] = 'Bearer ' + token;
      }

      try {
        const payload = jwtDecode<Record<string, unknown>>(token);
        const u: User = {
          email: payload.email as string,
          name: payload.name as string,
          picture: payload.picture as string,
        };
        setUser(u);
        setCachedUser(u);
      } catch {
        if (token !== 'offline-session') {
          setToken(null);
          setMemoryToken(null);
          delete api.defaults.headers.common['Authorization'];
          setUser(null);
        }
      }
    } else {
      setMemoryToken(null);
      delete api.defaults.headers.common['Authorization'];
      setUser(null);
    }

    const handleTokenRefresh = async (e: Event) => {
      if (e instanceof CustomEvent && e.detail) {
        try {
          const payload = jwtDecode<{ email: string }>(e.detail);
          const revision = ++activationRevision.current;
          if (isOtherAccount(payload.email)) {
            setIsReady(false);
            queryClient.clear();
            void forgetLastSeen();
          }
          await switchWorkoutAccount(payload.email);
          if (revision !== activationRevision.current || isSessionLogoutPending()) return;
          setToken(e.detail);
          setIsReady(true);
        } catch {
          /* Ignore malformed refresh notifications. */
        }
      }
    };
    const handleAuthFailed = (event: Event) => {
      const byChoice = event instanceof CustomEvent && event.detail?.reason === 'logout';
      const account = getCachedUser()?.email;
      if (account && !byChoice)
        noteSessionExpired(account, window.location.pathname + window.location.search);
      activationRevision.current++;
      clearSessionSignal();
      setToken(null);
      invalidateAuthSession();
      delete api.defaults.headers.common['Authorization'];
      setUser(null);
      setCachedUser(null);
      queryClient.clear();
      void forgetLastSeen();
      if (event instanceof CustomEvent && event.detail?.reason === 'logout') {
        holdSessionLogout();
        void beginSessionCleanup();
      } else {
        // It may arrive while the app is still opening, and that start steps aside when it does.
        setIsReady(true);
      }
    };
    window.addEventListener('token_refresh', handleTokenRefresh);
    window.addEventListener('auth_failed', handleAuthFailed);
    // Only an explicit sign-in lifts the mark of the logout, and it is the new session that is taken.
    const joinSignIn = async () => {
      await cleanupInFlight.current?.catch(() => undefined);
      releaseSessionLogout();
      await joinNewSession().catch(() => undefined);
    };
    const handleStorage = (event: StorageEvent) => {
      if (DEMO || event.key !== LOGOUT_KEY) return;
      if (event.newValue === null) void joinSignIn();
      else if (isSessionLogoutPending())
        handleAuthFailed(new CustomEvent('auth_failed', { detail: { reason: 'logout' } }));
    };
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('token_refresh', handleTokenRefresh);
      window.removeEventListener('auth_failed', handleAuthFailed);
      window.removeEventListener('storage', handleStorage);
    };
  }, [token, queryClient, beginSessionCleanup]);

  const login = async (jwtToken: string) => {
    const revision = ++activationRevision.current;
    setIsReady(false);
    await cleanupInFlight.current;
    if (revision !== activationRevision.current) return;
    const payload = jwtDecode<{ email: string; name: string; picture?: string }>(jwtToken);
    if (typeof payload.email !== 'string' || !payload.email.trim()) return;
    clearSessionLogoutPending();
    queryClient.clear();
    await forgetLastSeen();
    if (revision !== activationRevision.current) return;
    setMemoryToken(jwtToken);
    api.defaults.headers.common['Authorization'] = 'Bearer ' + jwtToken;
    await switchWorkoutAccount(payload.email);
    if (revision !== activationRevision.current || isSessionLogoutPending()) return;
    setToken(jwtToken);
    setIsReady(true);
    try {
      const payload = jwtDecode<Record<string, unknown>>(jwtToken);
      const u: User = {
        email: payload.email as string,
        name: payload.name as string,
        picture: payload.picture as string,
      };
      setUser(u);
      setCachedUser(u);
    } catch {
      // ignore
    }
    if (authBroadcast) {
      try {
        authBroadcast.postMessage({ type: 'TOKEN_REFRESHED', token: jwtToken });
      } catch {
        // ignore
      }
    }
  };

  const updateToken = async (newToken: string) => {
    const revision = ++activationRevision.current;
    await cleanupInFlight.current;
    if (revision !== activationRevision.current || isSessionLogoutPending()) return;
    const payload = jwtDecode<{ email: string }>(newToken);
    if (isOtherAccount(payload.email)) {
      setIsReady(false);
      queryClient.clear();
      void forgetLastSeen();
    }
    await switchWorkoutAccount(payload.email);
    if (revision !== activationRevision.current || isSessionLogoutPending()) return;
    setToken(newToken);
    setIsReady(true);
  };

  const logout = async () => {
    if (DEMO) {
      // Salir de la demo lleva a la portada real; no hay sesión que cerrar.
      window.location.assign('/');
      return;
    }
    // Antes de cerrar la sesión (luego ya no hay token): este dispositivo deja de recibir los avisos
    // de la cuenta. Con un tope, para que salir no se quede colgado sin red.
    await Promise.race([
      releasePushDeviceOnLogout().catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, 2500)),
    ]);
    await leaveSession();
  };

  const logoutEverywhere = async () => {
    if (DEMO) return logout();
    // It also takes this device off the account's notifications.
    await closeAllSessions();
    await leaveSession();
  };

  const leaveSession = async () => {
    activationRevision.current++;
    setIsReady(false);
    markSessionLogoutPending();
    const serverLogout = logoutSession().catch(() => {});
    googleLogout();
    setToken(null);
    setUser(null);
    setCachedUser(null);
    setMemoryToken(null);
    delete api.defaults.headers.common['Authorization'];
    if (authBroadcast) {
      try {
        authBroadcast.postMessage({ type: 'AUTH_LOGOUT' });
      } catch {
        // ignore
      }
    }

    queryClient.clear();
    await beginSessionCleanup(serverLogout);

    // Back to the landing, the entry for whoever has no session.
    window.location.href = '/';
  };

  return (
    <AuthContext.Provider
      value={{ token, user, login, logout, logoutEverywhere, updateToken, isReady }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
