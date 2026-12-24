import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { ExerciseDetailsModal } from '@/components/workout/exercise-details-modal';
import { WorkoutHistoryDetail } from '@/components/workout/history-detail';
import type { CompletedWorkout, Exercise } from '@/lib/workout/types';

const { recent } = vi.hoisted(() => ({ recent: { data: undefined as unknown } }));
vi.mock('@/api/client', () => ({ default: { get: vi.fn().mockResolvedValue({ data: [] }) } }));
vi.mock('@/lib/workout/api', async (original) => ({
  ...(await original<typeof import('@/lib/workout/api')>()),
  useRecentWorkouts: () => recent,
}));

const press = { id: 'press', name: 'Press', muscle: 'pecho', equipment: 'barra' } as Exercise;
const workout = (id: string, weight: string): CompletedWorkout => ({
  id,
  name: 'Torso',
  startedAt: 1_780_000_000_000,
  finishedAt: 1_780_003_600_000,
  exercises: [
    {
      id: `${id}-press`,
      exerciseId: 'press',
      notes: '',
      sets: [{ id: `${id}-1`, type: 'normal', weight, reps: '5', completed: true }],
    },
  ],
});

const show = (node: ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => {
  recent.data = undefined;
});

it('says which months the best of an exercise is from', () => {
  recent.data = [workout('w1', '80')];
  show(<ExerciseDetailsModal exercise={press} onClose={vi.fn()} />);
  expect(screen.getByText('kg máximo')).toBeInTheDocument();
  expect(screen.getByText('Últimos 12 meses')).toBeInTheDocument();
});

it('says that an exercise has no sets in those months, once that is known', () => {
  const none = 'Sin series en los últimos 12 meses';
  const { unmount } = show(<ExerciseDetailsModal exercise={press} onClose={vi.fn()} />);
  expect(screen.queryByText(none)).toBeNull();
  unmount();
  recent.data = [];
  show(<ExerciseDetailsModal exercise={press} onClose={vi.fn()} />);
  expect(screen.getByText(none)).toBeInTheDocument();
  expect(screen.queryByText('Últimos 12 meses')).toBeNull();
});

it('says it too beside the records of a workout', () => {
  const now = workout('w2', '90');
  show(
    <WorkoutHistoryDetail
      detail={now}
      history={[workout('w1', '80'), now]}
      catalog={new Map([['press', press]])}
      showRpe={false}
      setDetailId={vi.fn()}
      setDeletingId={vi.fn()}
      startFromHistory={vi.fn()}
    />,
  );
  expect(screen.getByText('Récords').parentElement).toHaveTextContent('Últimos 12 meses');
});
