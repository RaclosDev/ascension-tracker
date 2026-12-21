import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import api from '@/api/client';
import { ExerciseCard } from '@/components/workout/exercise-card';
import { RestBanner } from '@/components/workout/rest-banner';
import { FooterActions } from '@/components/workout/workout-footer-actions';
import { useSaveCustomExercise } from '@/lib/workout/api';
import { cleanSet, previousSetLabel } from '@/lib/workout/format';
import { cancelServerRestTimer, scheduleServerRestTimer } from '@/lib/workout/notifications';
import { useWorkoutStore } from '@/lib/workout/store';
import type { ActiveWorkout, RecentWorkout, WorkoutSet } from '@/lib/workout/types';

vi.mock('idb-keyval', () => ({
  get: vi.fn().mockResolvedValue(null),
  set: vi.fn().mockResolvedValue(undefined),
  del: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/lib/workout/notifications', () => ({
  scheduleServerRestTimer: vi.fn(),
  cancelServerRestTimer: vi.fn(),
  dismissRestNotifications: vi.fn(),
  initAudioAndNotifications: vi.fn(),
}));
vi.mock('@/api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn() },
}));
vi.mock('@/lib/workout/catalog-query', () => ({
  useExerciseCatalog: () => ({
    data: [{ id: 'bench', name: 'Press de banca', muscle: 'pecho', equipment: 'barra' }],
  }),
}));

const set = (id: string, extra: Partial<WorkoutSet> = {}): WorkoutSet => ({
  id,
  type: 'normal',
  weight: '80',
  reps: '5',
  completed: true,
  ...extra,
});
const session = (sets: WorkoutSet[], extra: Partial<ActiveWorkout> = {}): ActiveWorkout => ({
  name: 'Torso',
  startedAt: 60_000,
  exercises: [{ id: 'row', exerciseId: 'bench', notes: '', sets }],
  ...extra,
});
const store = () => useWorkoutStore.getState();
const sets = () => store().active!.exercises[0].sets;

let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  vi.mocked(api.get).mockResolvedValue({ data: [] });
  vi.mocked(api.post).mockResolvedValue({ data: { id: 'saved-1' } });
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } },
  });
  useWorkoutStore.setState({ ...useWorkoutStore.getInitialState() }, true);
});
afterEach(() => {
  onlineManager.setOnline(true);
  client.clear();
});

describe('a session that changes while it is being saved', () => {
  it('stays open as an edit of the saved workout, with the new set', async () => {
    useWorkoutStore.setState({ active: session([set('a')]) });
    onlineManager.setOnline(false);
    render(<FooterActions />, { wrapper });
    fireEvent.click(screen.getByRole('button', { name: 'Terminar entrenamiento' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await screen.findByText(/Sin conexión: se enviará al volver/);
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar resumen' }));

    act(() => {
      store().addSet('row', []);
      store().toggleSet('row', sets()[1].id);
    });
    await act(async () => onlineManager.setOnline(true));

    await waitFor(() => expect(store().active?.editingId).toBe('saved-1'));
    expect(sets()).toHaveLength(2);

    vi.mocked(api.put).mockResolvedValue({ data: { id: 'saved-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(store().active).toBeNull());
    expect(api.post).toHaveBeenCalledTimes(1);
    const [url, body] = vi.mocked(api.put).mock.calls[0];
    expect(url).toBe('/workouts/saved-1');
    expect((body as ActiveWorkout).exercises[0].sets).toHaveLength(2);
  });

  it('closes when only the summary was closed', async () => {
    useWorkoutStore.setState({ active: session([set('a')]) });
    onlineManager.setOnline(false);
    render(<FooterActions />, { wrapper });
    fireEvent.click(screen.getByRole('button', { name: 'Terminar entrenamiento' }));
    fireEvent.change(document.getElementById('finish-workout-notes')!, {
      target: { value: 'Buenas sensaciones ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await screen.findByText(/Sin conexión: se enviará al volver/);
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar resumen' }));
    await act(async () => onlineManager.setOnline(true));
    await waitFor(() => expect(store().active).toBeNull());
  });
});

it('keeps the notes of the summary when it closes without saving', () => {
  useWorkoutStore.setState({ active: session([set('a')]) });
  render(<FooterActions />, { wrapper });
  fireEvent.click(screen.getByRole('button', { name: 'Terminar entrenamiento' }));
  fireEvent.change(document.getElementById('finish-workout-notes')!, {
    target: { value: 'Molestia en el hombro' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar resumen' }));
  fireEvent.click(screen.getByRole('button', { name: 'Terminar entrenamiento' }));
  expect(document.getElementById('finish-workout-notes')).toHaveValue('Molestia en el hombro');
});

it('sends a workout with the id the server gave an exercise created mid-session', async () => {
  let answer!: () => void;
  vi.mocked(api.post).mockImplementation(async (url) => {
    if (url !== '/workouts/custom-exercises') return { data: { id: 'saved-1' } };
    await new Promise<void>((resolve) => (answer = resolve));
    return { data: { id: 'server-id', name: 'Remo casero' } };
  });
  const { result } = renderHook(() => useSaveCustomExercise(), { wrapper });
  act(() =>
    result.current.mutate({
      id: 'temp-id',
      name: 'Remo casero',
      muscle: 'dorsales',
      equipment: 'barra',
    }),
  );
  await waitFor(() => expect(answer).toBeDefined());

  const active = session([set('a')]);
  active.exercises[0].exerciseId = 'temp-id';
  useWorkoutStore.setState({ active });
  render(<FooterActions />, { wrapper });
  fireEvent.click(screen.getByRole('button', { name: 'Terminar entrenamiento' }));
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  expect(api.post).toHaveBeenCalledTimes(1);

  await act(async () => answer());
  await waitFor(() => expect(store().active).toBeNull());
  const [url, body] = vi.mocked(api.post).mock.calls[1];
  expect(url).toBe('/workouts');
  expect((body as ActiveWorkout).exercises[0].exerciseId).toBe('server-id');
});

describe('figures left half typed', () => {
  it.each([
    [{ rir: '2.' }, { rir: '2' }],
    [{ rir: '1.3' }, { rir: '1.5' }],
    [{ rir: '.' }, { rir: '' }],
    [{ rpe: '8.' }, { rpe: '8' }],
    [{ weight: '.' }, { weight: '' }],
    [{ weight: '-5' }, { weight: '' }],
    [{ weight: '82,5' }, { weight: '82.5' }],
  ])('%o is saved as %o', (typed, saved) => {
    expect(cleanSet(set('a', typed))).toMatchObject(saved);
  });

  it('does not blame the connection when the server refuses the workout', async () => {
    vi.mocked(api.post).mockRejectedValue({ response: { status: 400 } });
    useWorkoutStore.setState({ active: session([set('a')]) });
    render(<FooterActions />, { wrapper });
    fireEvent.click(screen.getByRole('button', { name: 'Terminar entrenamiento' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText(/El servidor no ha aceptado/)).toBeInTheDocument();
    expect(screen.queryByText(/recuperes conexión/)).toBeNull();
    expect(store().active).not.toBeNull();
  });
});

const lastTime = (): RecentWorkout => ({
  id: 'w1',
  name: 'Torso',
  startedAt: Date.now() - 86_400_000,
  finishedAt: Date.now() - 82_800_000,
  exercises: [
    {
      exerciseId: 'bench',
      sets: [
        { type: 'warmup', weight: '40', reps: '10', completed: true },
        { type: 'normal', weight: '80.5', reps: '8', completed: true },
        { type: 'normal', weight: '85', reps: '6', completed: true },
      ],
    },
  ],
});

it('ticking an untouched set takes the kilos and reps it suggests in grey', () => {
  client.setQueryData(['recentWorkouts'], [lastTime()]);
  useWorkoutStore.setState({
    active: session([set('a', { weight: '', reps: '', completed: false })]),
  });
  render(<ExerciseCard rowId="row" index={0} total={1} />, { wrapper });
  fireEvent.click(screen.getByRole('button', { name: 'Completar serie' }));
  expect(sets()[0]).toMatchObject({ weight: '80.5', reps: '8', completed: true });
});

it('compares warm-ups with warm-ups and working sets with working sets', () => {
  const history = [lastTime()];
  expect(previousSetLabel('bench', undefined, 0, history, true)).toBe('40 × 10');
  expect(previousSetLabel('bench', undefined, 0, history)).toBe('80.5 × 8');

  client.setQueryData(['recentWorkouts'], history);
  const blank = { weight: '', reps: '', completed: false };
  useWorkoutStore.setState({
    active: session([set('a', { ...blank, type: 'warmup' }), set('b', blank)]),
  });
  render(<ExerciseCard rowId="row" index={0} total={1} />, { wrapper });
  expect(screen.getByText('40 × 10')).toBeInTheDocument();
  expect(screen.getByText('80,5 × 8')).toBeInTheDocument();
});

it('repeating a workout keeps its warm-ups', () => {
  store().startFromHistory(lastTime());
  expect(sets().map((s) => s.type)).toEqual(['warmup', 'normal', 'normal']);
});

describe('rest', () => {
  afterEach(() => vi.useRealTimers());

  it('shows the right time from the first frame', () => {
    vi.useFakeTimers();
    useWorkoutStore.setState({
      active: session([set('a', { completed: false })]),
      restTimers: { bench: 180 },
    });
    render(<RestBanner />);
    act(() => void vi.advanceTimersByTime(600_000));
    act(() => store().toggleSet('row', 'a'));
    expect(screen.getByText('3:00')).toBeInTheDocument();
    expect(store().restTotal).toBe(180);
  });

  it('stops when the set that started it is unticked, not another one', () => {
    useWorkoutStore.setState({ active: session([set('a'), set('b', { completed: false })]) });
    store().toggleSet('row', 'b');
    store().toggleSet('row', 'a');
    expect(store().restUntil).not.toBeNull();
    store().toggleSet('row', 'b');
    expect(store().restUntil).toBeNull();
    expect(cancelServerRestTimer).toHaveBeenCalled();
  });

  it('does not run while correcting a saved workout', () => {
    useWorkoutStore.setState({
      active: session([set('a', { completed: false })], { editingId: 'w1' }),
    });
    store().toggleSet('row', 'a');
    expect(sets()[0].completed).toBe(true);
    expect(store().restUntil).toBeNull();
    expect(scheduleServerRestTimer).not.toHaveBeenCalled();
  });
});
