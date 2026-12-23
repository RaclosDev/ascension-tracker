import { MutationCache, QueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';

const statusOf = (error: unknown) =>
  (error as { response?: { status?: number } } | null)?.response?.status;

/** The request never got an answer: no coverage, a server that is down or one that takes too long. */
export const isNetworkError = (error: unknown) => {
  const err = error as { isAxiosError?: boolean; code?: string } | null;
  return !!err?.isAxiosError && statusOf(error) === undefined && err.code !== 'ERR_CANCELED';
};

export function createAppQueryClient(): QueryClient {
  return new QueryClient({
    // One notice for every write that did not leave the device; the form that asked for it keeps what
    // was typed. `ownNotice`: those that are kept here and sent later say it themselves.
    mutationCache: new MutationCache({
      onError: (error, _variables, _context, mutation) => {
        if (!isNetworkError(error) || mutation.meta?.ownNotice) return;
        toast.error('Sin conexión: este cambio no se ha guardado. Repítelo cuando vuelva.', {
          id: 'offline-write',
        });
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 1000 * 60 * 5,
        // A tab left for a while comes back with what it had, and is brought up to date behind.
        gcTime: 1000 * 60 * 30,
        refetchOnWindowFocus: false,
        // Each try can hang for 10 s: with bad coverage, one more and the screen says what happens.
        // What the server refuses will be refused again.
        retry: (failures, error) => {
          const status = statusOf(error);
          if (status !== undefined && status < 500 && status !== 408 && status !== 429)
            return false;
          return failures < (isNetworkError(error) ? 1 : 3);
        },
      },
      mutations: {
        // Paused writes lived only in memory: the screen said «Guardando…» and closing the app lost
        // them without a word. They are tried at once and, without a network, they fail out loud.
        networkMode: 'always',
      },
    },
  });
}
