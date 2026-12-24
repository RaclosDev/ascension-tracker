import { act, fireEvent, render, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider, type InfiniteData } from '@tanstack/react-query';
import type { ReactElement, ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import toast from 'react-hot-toast';
import { AxiosError } from 'axios';
import api from '../api/client';
import { useNutritionDiary } from '../hooks/nutrition/useNutritionDiary';
import {
  useDeleteCustomExercise,
  useDeleteTemplate,
  useDeleteWorkout,
  useSaveTemplate,
} from '../lib/workout/api';

vi.mock('../api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));
vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), dismiss: vi.fn() }),
}));
const mockedApi = vi.mocked(api, true);

/** Una respuesta que se queda esperando hasta que el test la suelta. */
function held<T>() {
  let settle: { resolve: (v: T) => void; reject: (e: unknown) => void } = {
    resolve: () => {},
    reject: () => {},
  };
  const promise = new Promise<T>((resolve, reject) => (settle = { resolve, reject }));
  return { promise, ...settle };
}

function wrapperWith(client: QueryClient) {
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

const newClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });

const log = { id: 7, date: '', mealIndex: 0, product: 'Avena', quantity: 100, kcal: 300 };

beforeEach(() => vi.clearAllMocks());

describe('borrar un alimento del diario', () => {
  beforeEach(() => {
    mockedApi.get.mockImplementation(async (url: string) => {
      const date = /date=([\d-]+)/.exec(url)?.[1] ?? '';
      if (url.startsWith('/nutrition/logs')) return { data: [{ ...log, date }] };
      return { data: url === '/settings' ? { kcal: 2000 } : [] };
    });
  });

  it('un doble toque manda un solo DELETE y la fila se va al momento', async () => {
    const pending = held<unknown>();
    mockedApi.delete.mockReturnValue(pending.promise as never);
    const { result } = renderHook(() => useNutritionDiary(), { wrapper: wrapperWith(newClient()) });
    await waitFor(() => expect(result.current.foodLogs).toHaveLength(1));

    act(() => {
      result.current.handleDeleteLog(7);
      result.current.handleDeleteLog(7);
    });
    await waitFor(() => expect(result.current.foodLogs).toHaveLength(0));
    act(() => result.current.handleDeleteLog(7));
    expect(mockedApi.delete).toHaveBeenCalledTimes(1);
    await act(async () => pending.resolve({}));
  });

  it('si el servidor falla, la fila vuelve y se avisa', async () => {
    mockedApi.delete.mockRejectedValue(new Error('offline'));
    const { result } = renderHook(() => useNutritionDiary(), { wrapper: wrapperWith(newClient()) });
    await waitFor(() => expect(result.current.foodLogs).toHaveLength(1));
    act(() => result.current.handleDeleteLog(7));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'No se pudo eliminar el alimento. Sigue en tu diario.',
      ),
    );
    expect(result.current.foodLogs).toHaveLength(1);
  });
});

type Page = { content: { id: string }[]; number: number; totalPages: number };

describe('borrar un entreno', () => {
  function seeded() {
    const client = newClient();
    client.setQueryData<InfiniteData<Page>>(['workoutHistory'], {
      pages: [{ content: [{ id: 'w1' }, { id: 'w2' }], number: 0, totalPages: 1 }],
      pageParams: [0],
    });
    client.setQueryData(['recentWorkouts'], [{ id: 'w1' }, { id: 'w2' }]);
    return client;
  }
  const historyIds = (client: QueryClient) =>
    client
      .getQueryData<InfiniteData<Page>>(['workoutHistory'])!
      .pages.flatMap((p) => p.content.map((w) => w.id));

  it('sale del historial al momento y un segundo toque no repite el DELETE', async () => {
    const pending = held<unknown>();
    mockedApi.delete.mockReturnValue(pending.promise as never);
    const client = seeded();
    const { result } = renderHook(() => useDeleteWorkout(), { wrapper: wrapperWith(client) });
    act(() => result.current.mutate('w1'));
    await waitFor(() => expect(historyIds(client)).toEqual(['w2']));
    expect(client.getQueryData(['recentWorkouts'])).toEqual([{ id: 'w2' }]);
    act(() => result.current.mutate('w1'));
    expect(mockedApi.delete).toHaveBeenCalledTimes(1);
    await act(async () => pending.resolve({}));
  });

  it('si falla, vuelve a su sitio y se avisa', async () => {
    mockedApi.delete.mockRejectedValue(new Error('500'));
    const client = seeded();
    const { result } = renderHook(() => useDeleteWorkout(), { wrapper: wrapperWith(client) });
    act(() => result.current.mutate('w1'));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'No se pudo borrar el entrenamiento. Sigue en tu historial.',
      ),
    );
    expect(historyIds(client)).toEqual(['w1', 'w2']);
    expect(client.getQueryData(['recentWorkouts'])).toEqual([{ id: 'w1' }, { id: 'w2' }]);
  });
});

it('si «Deshacer» un entreno borrado no llega, se puede volver a intentar', async () => {
  mockedApi.get.mockResolvedValue({ data: { id: 'w1', name: 'Torso' } });
  mockedApi.delete.mockResolvedValue({} as never);
  mockedApi.post.mockRejectedValueOnce(new AxiosError('x', 'ERR_NETWORK')).mockResolvedValue({});
  const { result } = renderHook(() => useDeleteWorkout(), { wrapper: wrapperWith(newClient()) });
  act(() => result.current.mutate('w1'));
  const tap = (notice: unknown, name: string) => {
    const { getByRole, unmount } = render((notice as (t: object) => ReactElement)({ id: 't' }));
    fireEvent.click(getByRole('button', { name }));
    unmount();
  };
  await waitFor(() => expect(toast.success).toHaveBeenCalled());
  tap(vi.mocked(toast.success).mock.lastCall![0], 'Deshacer');
  await waitFor(() => expect(toast.error).toHaveBeenCalled());
  tap(vi.mocked(toast.error).mock.lastCall![0], 'Reintentar');
  await waitFor(() => expect(mockedApi.post).toHaveBeenCalledTimes(2));
  expect(mockedApi.post).toHaveBeenLastCalledWith('/workouts', { id: 'w1', name: 'Torso' });
});

describe('borrar un entreno que no se ha podido leer antes', () => {
  const remove = (status?: number) => {
    mockedApi.get.mockRejectedValue(
      new AxiosError(
        'x',
        undefined,
        undefined,
        undefined,
        status ? ({ status } as never) : undefined,
      ),
    );
    mockedApi.delete.mockResolvedValue({} as never);
    const client = newClient();
    client.setQueryData(['recentWorkouts'], [{ id: 'w1' }]);
    const { result } = renderHook(() => useDeleteWorkout(), { wrapper: wrapperWith(client) });
    act(() => result.current.mutate('w1'));
    return client;
  };

  it.each([undefined, 500])('no lo borra y lo dice (%s)', async (status) => {
    const client = remove(status);
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'No se pudo borrar el entrenamiento. Sigue en tu historial.',
      ),
    );
    expect(mockedApi.delete).not.toHaveBeenCalled();
    expect(client.getQueryData(['recentWorkouts'])).toEqual([{ id: 'w1' }]);
  });

  it('si ya no existe, lo da por borrado', async () => {
    const client = remove(404);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Entrenamiento eliminado'));
    expect(toast.error).not.toHaveBeenCalled();
    expect(client.getQueryData(['recentWorkouts'])).toEqual([]);
  });
});

describe('plantillas y ejercicios propios', () => {
  it('borrar una plantilla que falla la devuelve a la lista con aviso', async () => {
    mockedApi.delete.mockRejectedValue(new Error('500'));
    mockedApi.get.mockResolvedValue({ data: [{ id: 't1', name: 'Pierna', exercises: [] }] });
    const client = newClient();
    client.setQueryData(['workoutTemplates'], [{ id: 't1', name: 'Pierna', exercises: [] }]);
    const { result } = renderHook(() => useDeleteTemplate(), { wrapper: wrapperWith(client) });
    act(() => result.current.mutate('t1'));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'No se pudo eliminar la plantilla. Sigue en tu lista.',
      ),
    );
    expect(client.getQueryData(['workoutTemplates'])).toEqual([
      { id: 't1', name: 'Pierna', exercises: [] },
    ]);
  });

  it('guardar una plantilla que falla avisa y no la deja en la lista', async () => {
    mockedApi.post.mockRejectedValue(new Error('500'));
    const client = newClient();
    client.setQueryData(['workoutTemplates'], []);
    const { result } = renderHook(() => useSaveTemplate(), { wrapper: wrapperWith(client) });
    act(() => result.current.mutate({ id: 't9', name: 'Nueva', exercises: [] }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'No se pudo guardar la plantilla. Inténtalo de nuevo.',
      ),
    );
    expect(client.getQueryData(['workoutTemplates'])).toEqual([]);
  });

  it('un doble toque al borrar un ejercicio propio manda un solo DELETE', async () => {
    const pending = held<unknown>();
    mockedApi.delete.mockReturnValue(pending.promise as never);
    const client = newClient();
    client.setQueryData(['customExercises'], [{ id: 'e1', name: 'Remo', custom: true }]);
    const { result } = renderHook(() => useDeleteCustomExercise(), {
      wrapper: wrapperWith(client),
    });
    act(() => result.current.mutate('e1'));
    await waitFor(() => expect(client.getQueryData(['customExercises'])).toEqual([]));
    act(() => result.current.mutate('e1'));
    expect(mockedApi.delete).toHaveBeenCalledTimes(1);
    await act(async () => pending.resolve({}));
  });
});
