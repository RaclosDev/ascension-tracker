import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', () => ({
  get: vi.fn().mockResolvedValue(null),
  set: vi.fn().mockResolvedValue(undefined),
  del: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../lib/workout/notifications', () => ({
  scheduleServerRestTimer: vi.fn(),
  cancelServerRestTimer: vi.fn(),
  dismissRestNotifications: vi.fn(),
  initAudioAndNotifications: vi.fn(),
}));

import { SwipeableSetRow } from '../components/workout/swipeable-set-row';
import { useWorkoutStore } from '../lib/workout/store';

beforeEach(() => useWorkoutStore.setState({ active: null }));

it('writes the effort in the kind the header says now, not the one it said before', () => {
  useWorkoutStore.getState().startFromProgramDay({
    id: 'd1',
    name: 'Torso',
    exercises: [{ exerciseId: 'e1', sets: 1, supersetGroup: null, notes: '' }],
  } as never);
  const exercise = () => useWorkoutStore.getState().active!.exercises[0];
  const row = (effortKind: 'RPE' | 'RIR') => (
    <SwipeableSetRow
      setId={exercise().sets[0].id}
      rowId={exercise().id}
      exerciseId="e1"
      i={0}
      workingIndex={0}
      previousIndex={0}
      only
      showRpe
      effortKind={effortKind}
      isCardio={false}
      cols="1fr"
      recentWorkouts={NONE}
    />
  );
  const { rerender } = render(row('RPE'));
  rerender(row('RIR'));
  fireEvent.change(screen.getByLabelText(/^RIR de la serie 1/), { target: { value: '2' } });
  expect(exercise().sets[0]).toMatchObject({ rir: '2' });
  expect(exercise().sets[0].rpe).toBeUndefined();
});

const NONE: never[] = [];
