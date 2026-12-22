import { fireEvent, render, screen } from '@testing-library/react';
import type { DraggableProvided } from '@hello-pangea/dnd';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import { ExerciseRow } from '../components/coach/editor/ExerciseRow';
import { newExercise, type ProgramExercise } from '../lib/coach/coachPrograms';
import { rowsOf, withRows } from '../lib/coach/prescription';

vi.mock('@/lib/workout/exercises', async (original) => ({
  ...(await original<object>()),
  useExerciseCatalog: () => ({ data: [] }),
}));

const drag = { innerRef: () => {}, draggableProps: {}, dragHandleProps: {} };
const reps = (exercise: ProgramExercise) => rowsOf(exercise).map((row) => row.reps);

/** Three sets with these repetitions, and what the plan holds after each change. */
function mount(...start: number[]) {
  const base = newExercise('x', 'Remo');
  const row = rowsOf(base)[0];
  let held = withRows(
    base,
    start.map((n) => ({ ...row, reps: n, repsMax: null })),
  );
  function Host() {
    const [exercise, setExercise] = useState(held);
    return (
      <ExerciseRow
        drag={drag as unknown as DraggableProvided}
        index={0}
        exercise={exercise}
        day={[exercise]}
        onSuperset={() => {}}
        onRemove={() => {}}
        onChange={(next) => {
          held = next;
          setExercise(next);
        }}
      />
    );
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Host />
    </QueryClientProvider>,
  );
  return () => reps(held);
}
const cell = () => screen.getByLabelText('Repeticiones de la serie 1');

it('puts every set back when what is typed cannot be read', () => {
  const plan = mount(15, 15, 15);
  fireEvent.focus(cell());
  fireEvent.change(cell(), { target: { value: '6' } });
  expect(plan()).toEqual([6, 6, 6]);
  fireEvent.change(cell(), { target: { value: '6-4' } });
  fireEvent.blur(cell());
  expect(plan()).toEqual([15, 15, 15]);
  expect(screen.getByRole('status')).toHaveTextContent('«6-4» no vale');
});

it('does not drag along a set that matched a half-typed figure', () => {
  const plan = mount(10, 1, 10);
  fireEvent.focus(cell());
  fireEvent.change(cell(), { target: { value: '1' } });
  fireEvent.change(cell(), { target: { value: '12' } });
  expect(plan()).toEqual([12, 1, 12]);
});
