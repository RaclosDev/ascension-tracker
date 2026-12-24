import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import api from '@/api/client';
import { FooterActions } from '@/components/workout/workout-footer-actions';
import { PendingWorkouts } from '@/components/workout/PendingWorkouts';
import { createAppQueryClient } from '@/lib/queryClient';
import toast from 'react-hot-toast';
import { useSaveTemplate } from '@/lib/workout/api';
import { flushWorkoutOutbox } from '@/lib/workout/outbox';
import { validatePersistedWorkout } from '@/lib/workout/persistedState';
import { useWorkoutStore } from '@/lib/workout/store';
import type { ActiveWorkout, Exercise } from '@/lib/workout/types';

vi.mock('idb-keyval', () => ({
  get: vi.fn().mockResolvedValue(null),
  set: vi.fn().mockResolvedValue(undefined),
  del: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/lib/workout/notifications', () => ({
  scheduleServerRestTimer: vi.fn(),
  cancelServerRestTimer: vi.fn(),
  dismissRestNotifications: vi.fn(),
}));
vi.mock('@/api/client', () => ({
  memoryToken: 'token',
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn() },
}));
vi.mock('@/lib/workout/catalog-query', () => ({
  useExerciseCatalog: () => ({
    data: [{ id: 'bench', name: 'Press de banca', muscle: 'pecho', equipment: 'barra' }],
  }),
}));

function session(startedAt: number): ActiveWorkout {
  return {
    name: 'Torso',
    startedAt,
    exercises: [
      {
        id: 'bench-row',
        exerciseId: 'bench',
        notes: '',
        sets: [{ id: 'done', type: 'normal', weight: '80', reps: '5', completed: true }],
      },
    ],
  };
}

function screenWith(client: QueryClient) {
  return render(
    <QueryClientProvider client={client}>
      <FooterActions />
    </QueryClientProvider>,
  );
}

const noNetwork = () => new AxiosError('Network Error', AxiosError.ERR_NETWORK);
const store = () => useWorkoutStore.getState();
const finish = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Terminar entrenamiento' }));
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
};

describe('saving a workout without a connection', () => {
  let client: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockResolvedValue({ data: [] });
    vi.mocked(api.post).mockRejectedValue(noNetwork());
    client = createAppQueryClient();
    useWorkoutStore.setState({ ...useWorkoutStore.getInitialState() }, true);
    useWorkoutStore.setState({ active: { ...session(1_000), clientSessionId: 'session-1' } });
  });
  afterEach(() => client.clear());

  it('a template waits for the exercise that is still only on this device', async () => {
    const made: Exercise = {
      id: 'here',
      name: 'Remo raro',
      muscle: 'espalda_alta',
      equipment: 'barra',
    };
    store().addPendingExercise(made);
    vi.mocked(api.post).mockImplementation(async (url, body) => ({
      data: { ...(body as object), ...(url.endsWith('custom-exercises') ? { id: 'server' } : {}) },
    }));
    const { result } = renderHook(() => useSaveTemplate(), {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });
    await act(() =>
      result.current.mutateAsync({
        id: 't1',
        name: 'Espalda',
        exercises: [{ exerciseId: 'here', sets: 3 }],
      }),
    );
    expect(vi.mocked(api.post).mock.calls.map(([url]) => url)).toEqual([
      '/workouts/custom-exercises',
      '/workouts/templates',
    ]);
    expect(api.post).toHaveBeenLastCalledWith(
      '/workouts/templates',
      expect.objectContaining({ exercises: [{ exerciseId: 'server', sets: 3 }] }),
    );
  });

  it('says it when «Enviar ahora» does not get through', async () => {
    const failed = vi.spyOn(toast, 'error');
    vi.mocked(api.post).mockRejectedValue(new AxiosError('Server', AxiosError.ERR_BAD_RESPONSE));
    act(() => {
      store().queueWorkout({ ...session(1_000), id: 'w1', endedAt: 2_000 } as never);
      store().clearActiveWorkout();
    });
    render(
      <QueryClientProvider client={client}>
        <PendingWorkouts />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Enviar ahora' }));
    await waitFor(() =>
      expect(failed).toHaveBeenCalledWith(expect.stringContaining('No se ha podido enviar')),
    );
    expect(store().outbox).toHaveLength(1);
  });

  it('closes the session, keeps it on the device and sends it once when the network returns', async () => {
    screenWith(client);
    finish();
    await waitFor(() => expect(store().active).toBeNull());
    expect(store().outbox).toHaveLength(1);
    expect(store().outbox[0].record).toMatchObject({ name: 'Torso', clientSessionId: 'session-1' });

    vi.mocked(api.post)
      .mockClear()
      .mockResolvedValue({ data: { id: 'saved-1' } });
    await Promise.all([flushWorkoutOutbox(client), flushWorkoutOutbox(client)]);
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(store().outbox).toHaveLength(0);
  });

  it('repeats the same key for the same content, so a lost answer does not make a second workout', async () => {
    screenWith(client);
    finish();
    await waitFor(() => expect(store().justFinished).toBeNull());
    await flushWorkoutOutbox(client);
    await flushWorkoutOutbox(client);
    const keys = vi
      .mocked(api.post)
      .mock.calls.map((call) => call[2]?.headers?.['Idempotency-Key'] as string);
    expect(keys.length).toBeGreaterThan(1);
    expect(keys[0]).toMatch(/^workout:session-1:[0-9a-f]{24}$/);
    expect(keys[1]).toBe(keys[0]);
    expect(store().outbox).toHaveLength(1);
  });

  it('survives closing the app: the queue is read back and a broken entry does not lose the rest', async () => {
    screenWith(client);
    finish();
    await waitFor(() => expect(store().outbox).toHaveLength(1));
    const state = JSON.parse(
      JSON.stringify(useWorkoutStore.persist.getOptions().partialize!(store())),
    );
    state.outbox.push({ record: { name: 'roto' } });
    const read = JSON.parse(validatePersistedWorkout(JSON.stringify({ state, version: 1 })));
    expect(read.state.outbox).toHaveLength(1);
    expect(read.state.outbox[0].record.clientSessionId).toBe('session-1');
  });

  it('does not close a different session that was started while the save was on its way', async () => {
    let fail!: (error: unknown) => void;
    vi.mocked(api.post).mockImplementation(() => new Promise((_, reject) => (fail = reject)));
    screenWith(client);
    finish();
    await waitFor(() => expect(fail).toBeDefined());
    act(() => {
      useWorkoutStore.setState({ active: session(2_000) });
    });
    await act(async () => fail(noNetwork()));
    await waitFor(() => expect(store().outbox).toHaveLength(1));
    expect(store().active?.startedAt).toBe(2_000);
  });

  it('says why the server refused a queued workout and lets it be opened again', async () => {
    screenWith(client);
    finish();
    await waitFor(() => expect(store().outbox).toHaveLength(1));
    vi.mocked(api.post)
      .mockClear()
      .mockRejectedValue({ response: { status: 400, data: { error: 'Series no válidas' } } });
    await flushWorkoutOutbox(client);
    await flushWorkoutOutbox(client);
    expect(api.post).toHaveBeenCalledTimes(1);

    render(
      <QueryClientProvider client={client}>
        <PendingWorkouts />
      </QueryClientProvider>,
    );
    expect(screen.getByText(/Series no válidas/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Revisar' }));
    expect(store().active).toMatchObject({ name: 'Torso', clientSessionId: 'session-1' });
    expect(store().outbox).toHaveLength(0);
  });

  it('sends first the exercise created offline and the workout with its real id', async () => {
    const mine = { id: 'temp-id', name: 'Remo casero', muscle: 'dorsales', equipment: 'barra' };
    store().addPendingExercise(mine as Exercise);
    const active = session(1_000);
    active.exercises[0].exerciseId = 'temp-id';
    useWorkoutStore.setState({ active: { ...active, clientSessionId: 'session-2' } });
    vi.mocked(api.get).mockRejectedValue(noNetwork());
    screenWith(client);
    finish();
    await waitFor(() => expect(store().outbox).toHaveLength(1));

    vi.mocked(api.get).mockResolvedValue({ data: [] });
    vi.mocked(api.post)
      .mockClear()
      .mockImplementation(async (url) => ({
        data: url === '/workouts' ? { id: 'saved-2' } : { ...mine, id: 'server-id' },
      }));
    await flushWorkoutOutbox(client);
    const calls = vi.mocked(api.post).mock.calls;
    expect(calls.map(([url]) => url)).toEqual(['/workouts/custom-exercises', '/workouts']);
    expect((calls[1][1] as ActiveWorkout).exercises[0].exerciseId).toBe('server-id');
    expect(store().pendingExercises).toHaveLength(0);
  });

  it('puts the picture of an exercise created offline with the preferences of this device', async () => {
    const mine = { id: 'temp-id', name: 'Remo casero', gifUrl: 'remo.gif' };
    store().addPendingExercise(mine as Exercise);
    client.setQueryData(['workoutPreferences'], {
      restPreset: 90,
      exerciseGifs: { bench: 'b.gif' },
    });
    vi.mocked(api.post).mockResolvedValue({ data: { ...mine, id: 'server-id' } });
    vi.mocked(api.get).mockImplementation(async (url) => ({
      data: url === '/workout-preferences' ? { exerciseGifs: { bench: 'b.gif' } } : [],
    }));
    vi.mocked(api.put).mockResolvedValue({ data: {} });
    await flushWorkoutOutbox(client);
    // The next preference saved here goes with these: without it, the picture was gone.
    expect(client.getQueryData(['workoutPreferences'])).toEqual({
      restPreset: 90,
      exerciseGifs: { bench: 'b.gif', 'server-id': 'remo.gif' },
    });
  });

  it('closes at the tap and marks the day as done, without the list of pending ones meanwhile', async () => {
    let answer!: (value: unknown) => void;
    vi.mocked(api.post).mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    const key = ['coaching', 'today', '2026-12-23'];
    client.setQueryData(key, [{ day: { id: 'day-1' }, completedWorkoutId: null, otherDays: [] }]);
    useWorkoutStore.setState({
      active: { ...session(1_000), clientSessionId: 'session-1', programDayId: 'day-1' },
    });
    screenWith(client);
    render(
      <QueryClientProvider client={client}>
        <PendingWorkouts />
      </QueryClientProvider>,
    );
    finish();
    expect(store().active).toBeNull();
    expect(store().outbox).toHaveLength(1);
    expect(screen.queryByRole('list', { name: 'Entrenos pendientes de enviar' })).toBeNull();
    await waitFor(() => expect(answer).toBeDefined());
    await act(async () => answer({ data: { id: 'saved-1' } }));
    await waitFor(() => expect(store().outbox).toHaveLength(0));
    expect(client.getQueryData(key)).toMatchObject([{ completedWorkoutId: 'saved-1' }]);
  });

  it('keeps on the device, with the reason, the one the server refuses', async () => {
    vi.mocked(api.post).mockRejectedValue({
      response: { status: 400, data: { error: 'No vale' } },
    });
    screenWith(client);
    finish();
    await waitFor(() => expect(store().outbox[0]?.refused).toBe('No vale'));
    expect(store().justFinished).toBeNull();
  });

  it('sends in the same pass the one finished while another was on its way', async () => {
    let answer!: (value: unknown) => void;
    vi.mocked(api.post)
      .mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)))
      .mockResolvedValue({ data: { id: 'saved-2' } });
    screenWith(client);
    finish();
    await waitFor(() => expect(answer).toBeDefined());
    act(() => {
      useWorkoutStore.setState({ active: { ...session(2_000), clientSessionId: 'session-2' } });
    });
    finish();
    await act(async () => answer({ data: { id: 'saved-1' } }));
    await waitFor(() => expect(store().outbox).toHaveLength(0));
    expect(api.post).toHaveBeenCalledTimes(2);
  });
});

describe('editing a workout that was changed on another device', () => {
  it('asks before writing over it and only then sends it without the old version', async () => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockResolvedValue({ data: [] });
    vi.mocked(api.put)
      .mockRejectedValueOnce({ response: { status: 409, data: { code: 'WORKOUT_CHANGED' } } })
      .mockResolvedValue({ data: { id: 'w1', version: 5 } });
    useWorkoutStore.setState({ ...useWorkoutStore.getInitialState() }, true);
    useWorkoutStore.setState({
      active: { ...session(1_000), editingId: 'w1', editingVersion: 3, editingFinishedAt: 61_000 },
    });
    const client = createAppQueryClient();
    screenWith(client);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText('Este entreno ha cambiado')).toBeInTheDocument();
    expect(vi.mocked(api.put).mock.calls[0][1]).toMatchObject({ version: 3 });
    expect(store().active).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Guardar la mía' }));
    await waitFor(() => expect(store().active).toBeNull());
    expect(vi.mocked(api.put).mock.calls[1][1]).not.toHaveProperty('version');
    client.clear();
  });
});
