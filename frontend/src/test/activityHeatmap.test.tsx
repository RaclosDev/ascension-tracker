import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { ActivityHeatmap } from '../components/workout/heatmap';
import type { RecentWorkout } from '../lib/workout/types';

const today = new Date();
const session = (weight: string, reps: string, completed = true) =>
  [
    {
      id: 'w',
      startedAt: today.getTime(),
      finishedAt: today.getTime(),
      exercises: [{ exerciseId: 'e', sets: [{ weight, reps, completed }] }],
    },
  ] as unknown as RecentWorkout[];

it('marks the day of a session without kilos, and not one without a set done', () => {
  const { rerender } = render(<ActivityHeatmap history={session('', '12')} />);
  expect(screen.getByTitle(/ · Entreno$/)).toHaveStyle('--calendar-strength: 0.25');
  rerender(<ActivityHeatmap history={session('100', '5')} />);
  expect(screen.getByTitle(/ · 500 kg$/)).toBeInTheDocument();
  rerender(<ActivityHeatmap history={session('100', '5', false)} />);
  expect(screen.queryByTitle(/ · /)).not.toBeInTheDocument();
});
