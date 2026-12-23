import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';

const exercise = (id: string, name: string) => ({ id, name, muscle: 'pecho', equipment: 'barra' });
vi.mock('@/lib/workout/catalog-query', () => ({
  useExerciseCatalog: () => ({ data: [exercise('press', 'Press'), exercise('fondos', 'Fondos')] }),
}));
vi.mock('@/lib/workout/api', async (original) => ({
  ...(await original<typeof import('@/lib/workout/api')>()),
  useCustomExercises: () => ({ data: [] }),
  useSaveCustomExercise: () => ({ mutate: vi.fn() }),
  useRecentWorkouts: () => ({ data: [] }),
  useWorkoutPreferencesActions: () => ({
    prefs: {},
    addGripOption: vi.fn(),
    addMachineOption: vi.fn(),
  }),
}));

import { ExercisePicker } from '@/components/workout/exercise-picker';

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
