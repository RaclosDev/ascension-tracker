import { afterEach, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { AxiosError, type AxiosResponse } from 'axios';
import toast from 'react-hot-toast';
import api from '../api/client';
import { createAppQueryClient } from '../lib/queryClient';
import { useImportWorkouts } from '../lib/workout/api';

vi.mock('../api/client', () => ({ default: { post: vi.fn() } }));
afterEach(() => vi.restoreAllMocks());

const answered = (status: number, data: unknown) =>
  new AxiosError(`Request failed with status code ${status}`, undefined, undefined, undefined, {
    status,
    data,
  } as AxiosResponse);

it.each([
  [
    new AxiosError('Network Error', AxiosError.ERR_NETWORK),
    'Sin conexión: no se ha importado nada. Inténtalo de nuevo cuando vuelva.',
  ],
  [answered(502, '<html>'), 'No se ha podido importar. Inténtalo de nuevo en un momento.'],
  [
    answered(400, { error: 'Has llegado al límite.' }),
    'No se ha podido importar. Has llegado al límite.',
  ],
])('says once and in Spanish why an import did not go through', async (error, text) => {
  vi.mocked(api.post).mockRejectedValueOnce(error);
  const notice = vi.spyOn(toast, 'error');
  const client = createAppQueryClient();
  const { result } = renderHook(() => useImportWorkouts(), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  result.current.mutate({ workouts: [] });
  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(notice.mock.calls.map(([message]) => message)).toEqual([text]);
});
