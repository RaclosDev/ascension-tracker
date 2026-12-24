import axios, { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import { jwtDecode } from 'jwt-decode';
import { isSessionLogoutPending, markSessionLogoutPending } from '../auth/sessionBoundary';
import { currentPushEndpoint } from '../lib/pushEndpoint';
import { gzipJson } from './gzip';
import { clearIdempotencyIntents, prepareIdempotency, settleIdempotency } from './idempotency';
import { getWorkoutAccountRevision } from '../lib/workout/accountIdentity';
import { DEMO } from '../demo/mode';
import { requestReauth } from '../auth/reauthRequest';

const baseUrl = import.meta.env.VITE_API_URL || '';

const api = axios.create({
  baseURL: baseUrl ? `${baseUrl}/api` : '/api',
  headers: { 'Content-Type': 'application/json' },
  withCredentials: true,
  timeout: 10000,
});

if (DEMO) {
  // La demo nunca llama al servidor: todas las peticiones las atiende un backend en memoria.
  api.defaults.adapter = async (config) => (await import('../demo/backend')).demoAdapter(config);
}

export let memoryToken: string | null = null;
let sessionRevision = 0;
let sessionGeneration = 0;
let logoutInProgress = false;
let sessionInvalidated = false;
type SessionRequest = InternalAxiosRequestConfig & {
  _retry?: boolean;
  _sessionGeneration?: number;
  _sessionSubject?: string | null;
  _accountRevision?: number;
  _reauthenticated?: boolean;
};

const tokenSubject = (token: string | null): string | null => {
  if (!token) return null;
  try {
    const subject = jwtDecode<{ sub?: unknown }>(token).sub;
    return typeof subject === 'string' ? subject : null;
  } catch {
    return null;
  }
};

const LEGACY_TOKEN_KEY = 'ascension_session_token';

// The access token lives only in memory; the HttpOnly refresh cookie restores it on reload.
// Older builds persisted it in Web Storage, so drop any copy they left behind.
const clearLegacyStoredToken = () => {
  if (typeof window === 'undefined') return;
  try {
    localStorage?.removeItem(LEGACY_TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
  try {
    sessionStorage?.removeItem(LEGACY_TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
};

clearLegacyStoredToken();

const isRealToken = (token: string | null) => !!token && token !== 'offline-session';

export const setMemoryToken = (token: string | null) => {
  // Opening with the saved profile while the refresh is on its way is no change of session: counted as
  // one, the refresh was thrown away when it arrived and every request went out twice.
  if (memoryToken !== token && (isRealToken(memoryToken) || isRealToken(token))) sessionRevision++;
  memoryToken = token;
  if (token) sessionInvalidated = false;
};

export const isTokenValid = (token: string | null): boolean => {
  if (!token) return false;
  if (token === 'offline-session') return false;
  try {
    const payload = jwtDecode<{ exp?: number }>(token);
    if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) return false;
    // Valid if it will not expire in the next 10 seconds
    return payload.exp * 1000 > Date.now() + 10_000;
  } catch {
    return false;
  }
};

export const authBroadcast =
  // La demo no comparte su sesión ficticia con otras pestañas de la app real.
  typeof BroadcastChannel !== 'undefined' && !DEMO ? new BroadcastChannel('ascension_auth') : null;

if (authBroadcast) {
  authBroadcast.onmessage = (event: MessageEvent) => {
    if (event.data?.type === 'TOKEN_REFRESHED' && event.data.token) {
      if (
        sessionInvalidated ||
        logoutInProgress ||
        isSessionLogoutPending() ||
        !isTokenValid(event.data.token)
      )
        return;
      setMemoryToken(event.data.token);
      api.defaults.headers.common['Authorization'] = 'Bearer ' + event.data.token;
      window.dispatchEvent(new CustomEvent('token_refresh', { detail: event.data.token }));
    } else if (event.data?.type === 'REQUEST_SESSION') {
      if (memoryToken && isTokenValid(memoryToken)) {
        try {
          authBroadcast.postMessage({ type: 'TOKEN_REFRESHED', token: memoryToken });
        } catch {
          // ignore
        }
      }
    } else if (event.data?.type === 'AUTH_LOGOUT') {
      clearIdempotencyIntents();
      invalidateAuthSession();
      window.dispatchEvent(new CustomEvent('auth_failed', { detail: { reason: 'logout' } }));
    }
  };
}

let activeRefreshPromise: Promise<string | null> | null = null;

/** The device's zone, so «today» is the athlete's and not the server's. */
const deviceTimeZone = (): string | undefined => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
};

/** An error answered to a request for a file comes as a Blob too: read it as the JSON it is. */
async function readBlobError(error: import('axios').AxiosError): Promise<void> {
  const data = error.response?.data;
  if (!error.response || !(data instanceof Blob) || !data.type.includes('json')) return;
  try {
    error.response.data = JSON.parse(await data.text());
  } catch {
    // Left as it came.
  }
}

api.interceptors.request.use(
  async (config) => {
    const sessionRequest = config as SessionRequest;
    sessionRequest._sessionGeneration ??= sessionGeneration;
    sessionRequest._accountRevision ??= getWorkoutAccountRevision();
    const authRequest = config.url?.startsWith('/auth/');
    const originalAuthorization = config.headers.Authorization;
    sessionRequest._sessionSubject ??= tokenSubject(
      typeof originalAuthorization === 'string' && originalAuthorization.startsWith('Bearer ')
        ? originalAuthorization.slice(7)
        : memoryToken,
    );
    const ensureSessionUnchanged = () => {
      if (
        !authRequest &&
        (sessionRequest._sessionGeneration !== sessionGeneration ||
          sessionRequest._accountRevision !== getWorkoutAccountRevision() ||
          (sessionRequest._sessionSubject !== null &&
            sessionRequest._sessionSubject !== tokenSubject(memoryToken)) ||
          isSessionLogoutPending())
      ) {
        settleIdempotency(config, 400);
        throw new axios.CanceledError('Session changed before request dispatch', config);
      }
    };
    ensureSessionUnchanged();
    const timeZone = deviceTimeZone();
    if (timeZone) config.headers['X-Time-Zone'] = timeZone;
    // Opened with the saved profile while the session is still being recovered: wait for it instead of
    // sending a request without a token that can only come back as a 401.
    if (memoryToken === 'offline-session' && activeRefreshPromise && !authRequest) {
      await activeRefreshPromise;
      ensureSessionUnchanged();
    }
    if (
      memoryToken &&
      memoryToken !== 'offline-session' &&
      config.url !== '/auth/refresh' &&
      config.url !== '/auth/logout'
    ) {
      config.headers.Authorization = 'Bearer ' + memoryToken;
    }
    await prepareIdempotency(config, tokenSubject(memoryToken));
    ensureSessionUnchanged();
    return config;
  },
  (error) => {
    return Promise.reject(error);
  },
);

export const invalidateAuthSession = () => {
  sessionGeneration++;
  sessionRevision++;
  setMemoryToken(null);
  sessionInvalidated = true;
  delete api.defaults.headers.common['Authorization'];
};

// A rejected token forces rotation even if its exp claim is still in the future.
export const refreshAccessToken = async (rejectedToken?: string | null): Promise<string | null> => {
  if (logoutInProgress || sessionInvalidated || isSessionLogoutPending()) return null;
  const canReuseToken = () => isTokenValid(memoryToken) && memoryToken !== rejectedToken;
  if (canReuseToken()) return memoryToken;
  if (activeRefreshPromise) return activeRefreshPromise;
  const revision = sessionRevision;

  activeRefreshPromise = (async () => {
    const performRefresh = async (): Promise<string | null> => {
      if (revision !== sessionRevision || canReuseToken()) return memoryToken;
      try {
        const res = await api.post<{ token: string }>(
          '/auth/refresh',
          {},
          { withCredentials: true },
        );
        // Logout or another login may have completed while the request was in flight.
        if (revision !== sessionRevision) return memoryToken;
        const newToken = res.data.token;
        if (typeof newToken !== 'string' || !newToken) throw new Error('Invalid refresh response');
        setMemoryToken(newToken);
        api.defaults.headers.common['Authorization'] = 'Bearer ' + newToken;
        try {
          authBroadcast?.postMessage({ type: 'TOKEN_REFRESHED', token: newToken });
        } catch {
          /* unavailable channel */
        }
        window.dispatchEvent(new CustomEvent('token_refresh', { detail: newToken }));
        return newToken;
      } catch (err) {
        if (revision !== sessionRevision) return memoryToken;
        // Policy, rate-limit and network errors must not be converted into logout.
        if ((err as import('axios').AxiosError).response?.status === 401) {
          invalidateAuthSession();
          window.dispatchEvent(new CustomEvent('auth_failed'));
          return null;
        }
        throw err;
      }
    };
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.locks?.request === 'function') {
        return await navigator.locks.request('ascension_token_refresh', performRefresh);
      }
      return await performRefresh();
    } finally {
      activeRefreshPromise = null;
    }
  })();
  return activeRefreshPromise;
};

/**
 * Another tab has signed in after a logout: this one asks the server for its own token. Whatever it held
 * went with the logout, so only the new session can answer.
 */
export const joinNewSession = async () => {
  if (logoutInProgress || isSessionLogoutPending()) return;
  sessionInvalidated = false;
  await refreshAccessToken();
};

/**
 * Closes every session of the account, this one included. It goes before `logoutSession`, with the token
 * still here: the server closes them by it. It throws when they have not been closed, and nothing changes.
 */
export const closeAllSessions = async () => {
  const token = await refreshAccessToken();
  if (!token || token === 'offline-session') throw new Error('No session to close');
  await api.post('/auth/logout', undefined, {
    params: { allDevices: true },
    headers: { Authorization: 'Bearer ' + token },
  });
};

export const logoutSession = async () => {
  markSessionLogoutPending();
  clearIdempotencyIntents();
  logoutInProgress = true;
  invalidateAuthSession();
  // Let a pending Set-Cookie finish before revoking it, so it cannot restore the cookie after logout.
  try {
    await activeRefreshPromise?.catch(() => null);
    const pushEndpoint = await currentPushEndpoint();
    await api.post('/auth/logout', undefined, {
      headers: pushEndpoint ? { 'X-Push-Endpoint': pushEndpoint } : undefined,
    });
  } finally {
    logoutInProgress = false;
  }
};

/**
 * A page instead of data: the sign-in of a public Wi-Fi or a proxy on the way, never the server. Taken for
 * an answer, what waits here to be sent would count as saved and go.
 */
const isWebPage = (response?: AxiosResponse) =>
  !!response &&
  response.status < 500 &&
  String(response.headers?.['content-type']).includes('text/html');
const notTheServer = ({ config, request }: AxiosResponse) => {
  settleIdempotency(config);
  return Promise.reject(new AxiosError('Network Error', AxiosError.ERR_NETWORK, config, request));
};

api.interceptors.response.use(
  (response) => {
    if (isWebPage(response)) return notTheServer(response);
    settleIdempotency(response.config, response.status);
    return response;
  },
  async (error: AxiosError) => {
    if (error.response && isWebPage(error.response)) return notTheServer(error.response);
    await readBlobError(error);
    const pending = error.config as SessionRequest | undefined;
    if (
      pending &&
      !pending._reauthenticated &&
      error.response?.status === 403 &&
      (error.response.data as { code?: string } | undefined)?.code === 'REAUTH_REQUIRED'
    ) {
      settleIdempotency(pending, 403);
      if (!(await requestReauth())) return Promise.reject(error);
      pending._reauthenticated = true;
      return api(pending);
    }
    if (error.response?.status !== 401) settleIdempotency(error.config, error.response?.status);
    const originalRequest = error.config as SessionRequest | undefined;
    if (
      !originalRequest ||
      error.response?.status !== 401 ||
      originalRequest._retry ||
      originalRequest.url === '/auth/refresh' ||
      originalRequest.url === '/auth/logout' ||
      // A wrong password or passkey is an answer, not an expired session.
      originalRequest.url?.startsWith('/auth/password/') ||
      originalRequest.url?.startsWith('/auth/passkeys/') ||
      window.location.pathname === '/login' ||
      window.location.pathname === '/registro'
    ) {
      settleIdempotency(originalRequest, error.response?.status);
      return Promise.reject(error);
    }
    originalRequest._retry = true;
    const authorization = originalRequest.headers.Authorization;
    const rejectedToken =
      typeof authorization === 'string' && authorization.startsWith('Bearer ')
        ? authorization.slice(7)
        : null;
    const subject = tokenSubject(rejectedToken);
    const sessionChanged = () =>
      originalRequest._sessionGeneration !== sessionGeneration ||
      (subject !== null &&
        tokenSubject(memoryToken) !== null &&
        subject !== tokenSubject(memoryToken));
    if (sessionChanged()) {
      settleIdempotency(originalRequest, 401);
      return Promise.reject(error);
    }
    let token: string | null;
    try {
      token = await refreshAccessToken(rejectedToken);
    } catch (refreshError) {
      settleIdempotency(originalRequest);
      throw refreshError;
    }
    if (!token || sessionChanged()) {
      settleIdempotency(originalRequest, 401);
      return Promise.reject(error);
    }
    originalRequest.headers.Authorization = 'Bearer ' + token;
    // Axios checks the original AbortSignal before dispatching this retry.
    return api(originalRequest);
  },
);

/**
 * A whole account's export or restore takes far longer than a normal call. With the default 10 s a slow
 * (but working) request is cut off and reported as a failure while the server keeps going.
 */
const BACKUP_TIMEOUT_MS = 120_000;

const downloadFile = async (
  url: string,
  fallbackName: string,
  type: string,
  emptyBytes = 0,
): Promise<boolean> => {
  const response = await api.get<Blob>(url, { responseType: 'blob', timeout: BACKUP_TIMEOUT_MS });
  if (response.data.size <= emptyBytes) return false;

  const contentDisposition = response.headers['content-disposition'] as string | undefined;
  let filename = fallbackName;

  if (contentDisposition) {
    const filenameMatch = contentDisposition.match(/filename="?([^";]+)"?/i);
    if (filenameMatch && filenameMatch[1]) {
      filename = filenameMatch[1].trim();
    }
  }

  const blob = new Blob([response.data], { type });
  const downloadUrl = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = downloadUrl;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(downloadUrl);
  return true;
};

const today = () => new Date().toISOString().split('T')[0];

export const exportUserData = () =>
  downloadFile('/user/export', `ascension-backup-${today()}.json`, 'application/json');

/** A ZIP with nothing inside is only its closing record. */
const EMPTY_ZIP_BYTES = 22;

/** The progress photos, which the JSON copy only lists; false when there are none to download. */
export const exportUserPhotos = () =>
  downloadFile(
    '/user/export/photos',
    `ascension-fotos-${today()}.zip`,
    'application/zip',
    EMPTY_ZIP_BYTES,
  );

export interface UserDataRestoreSummary {
  mode: 'OVERWRITE' | 'MERGE';
  workoutsRestored: number;
  customExercisesRestored: number;
  workoutTemplatesRestored: number;
  foodLogsRestored: number;
  mealsRestored: number;
  recipesRestored: number;
  savedFoodsRestored: number;
  stepsEntriesRestored: number;
  weightEntriesRestored: number;
  settingsRestored: boolean;
  restoredAt: string;
}

export const restoreUserData = async (
  backup: unknown,
  mode: 'OVERWRITE' | 'MERGE' = 'MERGE',
  confirmEmpty = false,
): Promise<UserDataRestoreSummary> => {
  const query = new URLSearchParams({ mode });
  if (confirmEmpty) {
    query.set('confirmEmpty', 'true');
  }
  const url = `/user/restore?${query.toString()}`;
  const compressed = await gzipJson(JSON.stringify(backup));
  const response = compressed
    ? await api.post<UserDataRestoreSummary>(url, compressed, {
        headers: { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip' },
        timeout: BACKUP_TIMEOUT_MS,
      })
    : await api.post<UserDataRestoreSummary>(url, backup, { timeout: BACKUP_TIMEOUT_MS });
  return response.data;
};

/** A double tap on a coaching action is one action: the second call gets the answer of the first. */
const sending = new Map<string, Promise<unknown>>();
const post = api.post.bind(api) as typeof api.post;
api.post = ((url: string, data?: unknown, config?: Parameters<typeof post>[2]) => {
  if (!/^\/coach(ing)?\//.test(url) || data instanceof FormData || data instanceof Blob)
    return post(url, data, config);
  const key = JSON.stringify([sessionGeneration, url, data ?? null, config?.params ?? null]);
  const running = sending.get(key);
  if (running) return running;
  const request = post(url, data, config).finally(() => sending.delete(key));
  sending.set(key, request);
  return request;
}) as typeof api.post;

export default api;
