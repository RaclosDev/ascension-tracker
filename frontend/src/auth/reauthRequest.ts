/**
 * The server asks for a recent sign-in before deleting, exporting or restoring an account (403 with
 * `REAUTH_REQUIRED`). The API client waits here while ReauthGate, mounted by Layout, asks for it.
 */
type Resolver = (confirmed: boolean) => void;

let waiting: Resolver[] = [];
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

export function requestReauth(): Promise<boolean> {
  if (listeners.size === 0) return Promise.resolve(false);
  return new Promise((resolve) => {
    waiting = [...waiting, resolve];
    notify();
  });
}

export function settleReauth(confirmed: boolean): void {
  const resolvers = waiting;
  waiting = [];
  notify();
  resolvers.forEach((resolve) => resolve(confirmed));
}

export const isReauthPending = () => waiting.length > 0;

export function subscribeReauth(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The person closed «Confirma que eres tú»: nothing was done, and nothing failed either. */
export function isReauthCancelled(error: unknown): boolean {
  const { response, config } = (error ?? {}) as {
    response?: { data?: { code?: string } };
    config?: { _reauthenticated?: boolean };
  };
  return response?.data?.code === 'REAUTH_REQUIRED' && !config?._reauthenticated;
}
