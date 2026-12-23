import { beforeEach, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import toast from 'react-hot-toast';
import { ExerciseTrend } from '@/components/workout/ExerciseTrend';
import { ExerciseDetailsModal } from '@/components/workout/exercise-details-modal';
import { CreateExerciseModal } from '@/components/workout/exercises/CreateExerciseModal';
import { LiveSession } from '@/components/workout/live-session';
import { WorkoutCelebrationModal } from '@/components/workout/WorkoutCelebrationModal';
import { toDatetimeField } from '@/lib/workout/format';
import { useWorkoutStore } from '@/lib/workout/store';
import type { ActiveWorkout, CompletedWorkout, Exercise, WorkoutSet } from '@/lib/workout/types';

vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { error: vi.fn() }) }));
const { recent } = vi.hoisted(() => ({ recent: { data: [] as unknown[] } }));
vi.mock('@/lib/workout/api', async (original) => ({
  ...(await original<typeof import('@/lib/workout/api')>()),
  useRecentWorkouts: () => recent,
}));
vi.mock('@/lib/workout/use-exercise-map', () => ({
  useExerciseMap: () =>
    new Map([
      ['mio', { id: 'mio', name: 'Remo casero', custom: true }],
      ['press', { id: 'press', name: 'Press' }],
    ]),
}));

const store = () => useWorkoutStore.getState();
const set = (extra: Partial<WorkoutSet> = {}): WorkoutSet => ({
  id: 's',
  type: 'normal',
  weight: '80',
  reps: '5',
  completed: true,
  ...extra,
});
const startedAt = new Date(2026, 5, 10, 18, 30).getTime();
const saved: CompletedWorkout = {
  id: 'w1',
  name: 'Otro',
  startedAt,
  finishedAt: startedAt + 3_600_000,
  exercises: [{ id: 'r', exerciseId: 'press', notes: '', sets: [set()] }],
};
const running: ActiveWorkout = {
  name: 'En curso',
  clientSessionId: 'c1',
  startedAt,
  exercises: saved.exercises,
};

const wrapper = ({ children }: { children: ReactNode }) => (
  <MemoryRouter>
    <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
  </MemoryRouter>
);

beforeEach(() => {
  vi.clearAllMocks();
  recent.data = [];
  useWorkoutStore.setState({ ...useWorkoutStore.getInitialState() }, true);
});

it.each([
  ['empty', () => store().startEmpty()],
  ['a template', () => store().startFromTemplate({ id: 't', name: 'T', exercises: [] }, [])],
  ['the coach day', () => store().startFromProgramDay({ id: 'd', name: 'D', exercises: [] })],
  ['repeating', () => store().startFromHistory(saved)],
  ['editing', () => store().editWorkout(saved)],
])('starting %s never replaces the session under way, and says why', (_, start) => {
  useWorkoutStore.setState({ active: running });
  start();
  expect(store().active).toBe(running);
  expect(toast.error).toHaveBeenCalledWith('Termina el entreno actual primero', expect.anything());
});

it('a session with nothing in it gives way', () => {
  store().startEmpty();
  store().startFromHistory(saved);
  expect(store().active?.name).toBe('Otro');
  expect(toast.error).not.toHaveBeenCalled();
});

it('emptying the date of an edited workout keeps the one it had', () => {
  store().editWorkout(saved);
  render(<LiveSession />, { wrapper });
  const field = screen.getByLabelText('Fecha y hora');
  fireEvent.change(field, { target: { value: '' } });
  expect(store().active?.startedAt).toBe(startedAt);
  fireEvent.blur(field);
  expect(field).toHaveValue('2026-06-10T18:30');
  fireEvent.change(field, { target: { value: '2026-06-09T10:00' } });
  expect(toDatetimeField(store().active!.startedAt)).toBe('2026-06-09T10:00');
});

it('does not finish a workout without its date', () => {
  const onSave = vi.fn();
  render(
    <WorkoutCelebrationModal open onClose={vi.fn()} activeWorkout={running} onSave={onSave} />,
    {
      wrapper,
    },
  );
  fireEvent.change(screen.getByLabelText('Fecha y hora del entrenamiento'), {
    target: { value: '' },
  });
  expect(screen.getByRole('alert')).toHaveTextContent('fecha');
  expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled();
});

it('the sheet of a run says kilometres and time, without grips', () => {
  recent.data = [
    {
      ...saved,
      exercises: [
        {
          exerciseId: 'run',
          sets: [set({ weight: '', reps: '', distance: '5', duration: '25:00' })],
        },
      ],
    },
  ];
  const run = { id: 'run', name: 'Correr', muscle: 'cardio', equipment: 'maquina' } as Exercise;
  render(<ExerciseDetailsModal exercise={run} onClose={vi.fn()} />, { wrapper });
  expect(screen.getByText('km máximo').parentElement).toHaveTextContent('5');
  expect(screen.getByText('Tiempo máximo').nextSibling).toHaveTextContent('25:00');
  expect(screen.getByText('5 km · 25:00')).toBeInTheDocument();
  expect(screen.queryByText('Filtrar por agarre')).toBeNull();
});

it('draws the curve of a run and of a plank in their own unit', () => {
  const days = (sets: Partial<WorkoutSet>[]) =>
    sets.map((s, i) => ({ date: startedAt - i * 86_400_000, sets: [set({ weight: '', ...s })] }));
  const { rerender } = render(
    <ExerciseTrend
      measure="time"
      sessions={days(['30:00', '27:30', '25:00'].map((duration) => ({ reps: '', duration })))}
    />,
  );
  expect(screen.getByRole('img')).toHaveAccessibleName(/de 25:00 a 30:00 minutos/);
  rerender(
    <ExerciseTrend
      measure="seconds"
      sessions={days([{ reps: '60' }, { reps: '50' }, { reps: '40' }])}
    />,
  );
  expect(screen.getByRole('img')).toHaveAccessibleName(/de 40 a 60 segundos/);
});

it('does not make two own exercises with the same name; a catalogue one is only said', () => {
  render(<CreateExerciseModal isOpen onClose={vi.fn()} onSubmit={vi.fn()} />, { wrapper });
  const name = screen.getByLabelText('Nombre del ejercicio');
  const pick = (label: string, value: string) =>
    act(() => void fireEvent.change(screen.getByLabelText(label), { target: { value } }));
  pick('Grupo muscular objetivo', 'pecho');
  pick('Equipamiento necesario', 'barra');
  fireEvent.change(name, { target: { value: ' remo  CASERO' } });
  expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled();
  fireEvent.change(name, { target: { value: 'Press' } });
  expect(screen.getByText('Ya tienes un ejercicio con ese nombre.')).toBeInTheDocument();
});
