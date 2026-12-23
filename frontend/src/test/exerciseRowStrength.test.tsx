import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { DraggableProvided } from '@hello-pangea/dnd';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { ExerciseRow } from '../components/coach/editor/ExerciseRow';
import { newExercise } from '../lib/coach/coachPrograms';
import { useShowsStrength } from '../lib/coach/terms';

vi.mock('@/lib/workout/exercises', async (original) => ({
  ...(await original<object>()),
  useExerciseCatalog: () => ({ data: [] }),
}));
vi.mock('@/lib/coach/terms', async (original) => ({
  ...(await original<object>()),
  useShowsStrength: vi.fn(),
}));
afterEach(cleanup);

function options(strength: boolean) {
  vi.mocked(useShowsStrength).mockReturnValue(strength);
  const drag = { innerRef: () => {}, draggableProps: {}, dragHandleProps: {} };
  const exercise = newExercise('x', 'Remo');
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ExerciseRow
        drag={drag as unknown as DraggableProvided}
        index={0}
        exercise={exercise}
        day={[exercise]}
        onSuperset={() => {}}
        onRemove={() => {}}
        onChange={() => {}}
      />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: /^Más opciones de/ }));
  return screen.queryByLabelText('La carga se pauta en');
}

it('offers percentages of the TM only to a coach with somewhere to write it', () => {
  expect(options(true)).not.toBeNull();
  cleanup();
  expect(options(false)).toBeNull();
});
