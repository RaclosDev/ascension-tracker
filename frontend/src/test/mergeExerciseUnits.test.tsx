import { expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createAppQueryClient } from '../lib/queryClient';
import { MergeExerciseModal } from '../components/workout/exercises/MergeExerciseModal';
import type { Exercise } from '../lib/workout/types';

vi.mock('../api/client', () => ({ default: { get: () => new Promise(() => {}) } }));

it.each([
  [
    's-',
    'reps-',
    'Uno cuenta segundos y el otro repeticiones: las series antiguas se leerán como repeticiones.',
  ],
  [
    'reps-',
    'min-',
    'Uno cuenta repeticiones y el otro minutos: las series antiguas se leerán como minutos.',
  ],
  ['s-', 's-', null],
  ['reps-', '', null],
])('warns before merging %s into %s only when they count different things', (from, to, text) => {
  const exercise = (id: string, name: string) =>
    ({ id, name, muscle: 'dorsales', equipment: 'barra', custom: true }) as Exercise;
  const source = exercise(`${from}1`, 'Colgado uno');
  const target = exercise(`${to}2`, 'Colgado dos');
  render(
    <QueryClientProvider client={createAppQueryClient()}>
      <MergeExerciseModal
        isOpen
        onClose={() => {}}
        sourceExercise={source}
        allExercises={[source, target]}
        customExercises={[source, target]}
        history={[]}
      />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByText('Colgado dos'));
  expect(screen.getByText('Fusionar definitivamente')).toBeTruthy();
  const warning = screen.queryByText(/series antiguas/);
  expect(warning?.textContent ?? null).toBe(text);
});
