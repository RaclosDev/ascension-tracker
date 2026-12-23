import { useState } from 'react';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';

const own = [
  { id: 'mio', name: 'Prensa casera', muscle: 'pecho', equipment: 'barra', custom: true },
];
const exercise = (id: string, name: string) => ({ id, name, muscle: 'pecho', equipment: 'barra' });
vi.mock('@/lib/workout/catalog-query', () => ({
  useExerciseCatalog: () => ({ data: [exercise('press', 'Press'), exercise('fondos', 'Fondos')] }),
}));
vi.mock('@/lib/workout/use-exercise-map', () => ({ useExerciseMap: () => new Map() }));
vi.mock('@/lib/workout/api', async (original) => ({
  ...(await original<typeof import('@/lib/workout/api')>()),
  useCustomExercises: () => ({ data: own }),
  useSaveCustomExercise: () => ({ mutate: vi.fn() }),
  useRecentWorkouts: () => ({ data: [] }),
  useWorkoutPreferencesActions: () => ({
    prefs: {},
    addGripOption: vi.fn(),
    addMachineOption: vi.fn(),
  }),
}));

import { ExercisePicker } from '@/components/workout/exercise-picker';
import { useExerciseFilters } from '@/hooks/workout/useExerciseFilters';
import type { Exercise } from '@/lib/workout/types';

function Session() {
  const [rows, setRows] = useState([{ exerciseId: 'press', id: 0 }]);
  return (
    <MemoryRouter>
      <ExercisePicker
        inUse={rows}
        onPick={({ exerciseId }) => setRows([...rows, { exerciseId, id: rows.length }])}
        onUnpick={(row) => setRows(rows.filter((r) => r.id !== row.id))}
        onClose={vi.fn()}
      />
    </MemoryRouter>
  );
}

it('takes out with a second tap what was just added, and never what was there before', () => {
  render(<Session />);
  fireEvent.click(screen.getByRole('button', { name: 'Todos' }));
  expect(screen.getByRole('button', { name: 'Press, ya añadido' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Añadir Fondos' }));
  expect(screen.getByRole('button', { name: 'Listo · 1' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Quitar Fondos' }));
  expect(screen.queryByRole('button', { name: /^Listo/ })).toBeNull();
  expect(screen.getByRole('button', { name: 'Añadir Fondos' })).toBeEnabled();
});

it('looks everywhere when searching from the basics, so an own exercise is not made twice', async () => {
  render(<Session />);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'prensa casera' } });
  expect(await screen.findByRole('button', { name: 'Añadir Prensa casera' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Todos' })).toHaveAttribute('aria-pressed', 'true');
});

it('the library looks everywhere too, and goes back to the basics', () => {
  const { result } = renderHook(() => useExerciseFilters({ customExercises: own as Exercise[] }));
  act(() => result.current.setQuery('prensa casera'));
  expect(result.current.filter).toBe('todos');
  expect(result.current.filteredExercises[0].id).toBe('mio');
  act(() => result.current.setQuery(''));
  expect(result.current.filter).toBe('basicos');
  expect(result.current.filteredExercises.some((ex) => ex.id === 'mio')).toBe(false);
});
