import { confirmAction } from '../lib/confirmation';
vi.mock('../lib/confirmation', () => ({ confirmAction: vi.fn().mockResolvedValue(true) }));
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import api from '../api/client';
import CoachProgramEditorPage from '../pages/CoachProgramEditorPage';
import CoachProgramAdaptPage from '../pages/CoachProgramAdaptPage';
import { clearSessionDrafts } from '../lib/sessionDrafts';
import {
  addDay,
  copyDay,
  copyWeek,
  weekHasPercent,
  emptyProgram,
  moveItem,
  newExercise,
  programProblems,
  setWeeks,
  updateDay,
  type Program,
} from '../lib/coach/coachPrograms';
import { addDays, format } from 'date-fns';
import { chooseDate, chooseOption } from './selectMenu';

vi.mock('../api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { email: 'coach@example.test' } }),
}));
vi.mock('../lib/workout/catalog-query', () => ({
  useExerciseCatalog: () => ({
    data: [
      { id: 'bench-press', name: 'Press banca', muscle: 'pecho', equipment: 'barra' },
      { id: 'squat', name: 'Sentadilla', muscle: 'cuadriceps', equipment: 'barra' },
    ],
  }),
}));
vi.mock('../lib/workout/api', () => ({
  isUnavailable: () => false,
  useWorkoutPreferences: () => ({ data: undefined }),
  useCustomExercises: () => ({
    useNamedExercises: () => [],
    data: [
      {
        id: 'c-1',
        name: 'Press en polea propio',
        muscle: 'pecho',
        equipment: 'polea',
        custom: true,
      },
    ],
  }),
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../lib/coach/library', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/coach/library')>()),
  useLibraryItems: () => ({ data: [], isSuccess: true }),
  useSaveLibraryItem: () => ({ mutate: vi.fn(), isPending: false }),
}));

const mockedApi = vi.mocked(api);

function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/entrenador/programas/:programId" element={<CoachProgramEditorPage />} />
          <Route
            path="/entrenador/atletas/:linkId/programas/:assignmentId/adaptar"
            element={<CoachProgramAdaptPage />}
          />
          <Route path="/entrenador/atletas/:linkId" element={<p>Ficha del atleta</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  clearSessionDrafts();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('program editor helpers', () => {
  const withDay = (): Program => {
    const p = addDay({ ...emptyProgram(), name: 'P', weeks: 3 }, 1, 2);
    return updateDay(p, 1, 2, (d) => ({ ...d, exercises: [newExercise('squat', 'Sentadilla')] }));
  };

  it('adds days sorted and ignores an occupied slot', () => {
    let p = addDay(withDay(), 1, 1);
    p = addDay(p, 1, 2);
    expect(p.days.map((d) => d.dayIndex)).toEqual([1, 2]);
    expect(p.days[1].exercises).toHaveLength(1);
  });

  it('copies a day and a week as independent copies', () => {
    const original = withDay();
    const p = copyDay(original, { week: 1, dayIndex: 2 }, { week: 2, dayIndex: 4 });
    expect(p.days.map((d) => [d.week, d.dayIndex])).toEqual([
      [1, 2],
      [2, 4],
    ]);
    p.days[1].exercises[0].sets = 9;
    expect(original.days[0].exercises[0].sets).toBe(3);

    const weekly = copyWeek(addDay(original, 3, 6), 1, 3);
    expect(weekly.days.filter((d) => d.week === 3).map((d) => d.dayIndex)).toEqual([2]);
    expect(copyWeek(original, 1, 4)).toBe(original);
  });

  it('raises the percentages of the training max with each week, and nothing else', () => {
    const load = (mode: 'PERCENT_TM' | 'PERCENT_TOP' | 'KG', amount: number) => ({
      mode,
      amount,
      unit: 'TOTAL' as const,
    });
    const set = { kind: 'WORK' as const, reps: 5, rpe: null, rir: null };
    const original = withDay();
    expect(weekHasPercent(original, 1)).toBe(false);
    original.days[0].exercises[0].prescription = {
      load: load('PERCENT_TM', 70),
      sets: [
        { ...set, load: load('PERCENT_TM', 80) },
        { ...set, load: load('PERCENT_TOP', 90) },
        { ...set, load: load('KG', 100) },
        { ...set, load: load('PERCENT_TM', 199) },
        { ...set, load: null },
      ],
    };
    expect(weekHasPercent(original, 1)).toBe(true);
    const third = copyWeek(original, 1, 3, 2.5).days.find((d) => d.week === 3)!;
    const { prescription } = third.exercises[0];
    expect(prescription?.load?.amount).toBe(75);
    expect(prescription?.sets?.map((s) => s.load?.amount)).toEqual([85, 90, 100, 200, undefined]);
    expect(original.days[0].exercises[0].prescription.sets?.[0].load?.amount).toBe(80);
  });

  it('drops days beyond a shorter program and clamps the weeks', () => {
    const p = copyWeek(withDay(), 1, 3);
    expect(setWeeks(p, 2).days.every((d) => d.week <= 2)).toBe(true);
    expect(setWeeks(p, 99).weeks).toBe(52);
    expect(setWeeks(p, 0).weeks).toBe(1);
  });

  it('moves items and reports what the backend would reject', () => {
    expect(moveItem(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    expect(moveItem(['a'], 0, 3)).toEqual(['a']);

    const bad = updateDay(withDay(), 1, 2, (d) => ({
      ...d,
      name: ' ',
      exercises: [{ ...d.exercises[0], repsMin: 10, repsMax: 5, sets: 0, targetRpe: 11 }],
    }));
    expect(programProblems({ ...bad, name: '' })).toHaveLength(5);
    expect(programProblems(withDay())).toEqual([]);
  });
});

describe('CoachProgramEditorPage', () => {
  it('builds a new program and saves it whole', async () => {
    mockedApi.post.mockImplementation((_url: string, body: unknown) =>
      Promise.resolve({ data: { ...(body as Program), id: 'p-9' } }),
    );
    mockedApi.get.mockImplementation(() => new Promise(() => {}));
    renderAt('/entrenador/programas/nuevo');

    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Hipertrofia' } });
    fireEvent.click(screen.getByRole('button', { name: 'Añadir entrenamiento el lunes' }));
    fireEvent.change(screen.getByLabelText('Buscar ejercicio para añadir'), {
      target: { value: 'press' },
    });
    expect(screen.getByText('Press en polea propio')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: /^Press banca$/ }));
    fireEvent.change(screen.getByLabelText('RIR de la serie 1'), { target: { value: '2' } });
    expect(screen.getByLabelText('Arrastrar Press banca')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    await waitFor(() => expect(mockedApi.post).toHaveBeenCalledTimes(1));
    const [url, body] = mockedApi.post.mock.calls[0] as [string, Program];
    expect(url).toBe('/coach/programs');
    expect(body.id).toBeUndefined();
    expect(body.name).toBe('Hipertrofia');
    expect(body.days).toHaveLength(1);
    expect(body.days[0]).toMatchObject({ week: 1, dayIndex: 1 });
    expect(body.days[0].exercises[0]).toMatchObject({
      exerciseId: 'bench-press',
      exerciseName: 'Press banca',
      targetRir: 2,
      sets: 3,
      prescription: {
        load: null,
        sets: Array(3).fill(expect.objectContaining({ reps: 8, repsMax: 12, rir: 2 })),
      },
    });
  });

  it('recovers an unsaved program after navigation and keeps it after a failed save', async () => {
    mockedApi.get.mockImplementation(() => new Promise(() => {}));
    mockedApi.post.mockRejectedValue(new Error('offline'));
    const first = renderAt('/entrenador/programas/nuevo');
    fireEvent.change(screen.getByLabelText('Nombre'), {
      target: { value: 'Borrador recuperable' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Añadir entrenamiento el lunes' }));
    first.unmount();
    renderAt('/entrenador/programas/nuevo');
    expect(screen.getByLabelText('Nombre')).toHaveValue('Borrador recuperable');
    expect(screen.getByLabelText('Buscar ejercicio para añadir')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Conservamos tus cambios');
    expect(screen.getByLabelText('Nombre')).toHaveValue('Borrador recuperable');
  });

  it('blocks publishing empty days and previews the program before publication', async () => {
    mockedApi.get.mockImplementation(() => new Promise(() => {}));
    mockedApi.post.mockImplementation((_url: string, body: unknown) =>
      Promise.resolve({
        data: { ...(body as Program), id: 'p-ready', updatedAt: '2026-11-11T12:00:00Z' },
      }),
    );
    renderAt('/entrenador/programas/nuevo');
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Listo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Añadir entrenamiento el lunes' }));
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Buscar ejercicio para añadir'), {
      target: { value: 'press' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Press banca$/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Vista previa' }));
    expect(screen.getByRole('region', { name: 'Vista previa del bloque' })).toHaveTextContent(
      'Press banca',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() =>
      expect(mockedApi.post).toHaveBeenCalledWith(
        '/coach/programs',
        expect.objectContaining({ status: 'READY' }),
      ),
    );
  });

  it('preserves a conflicting local draft as a separate program', async () => {
    const original: Program = {
      ...emptyProgram(),
      id: 'p-1',
      name: 'Original',
      updatedAt: '2026-11-11T10:00:00Z',
    };
    mockedApi.get.mockResolvedValue({ data: original });
    const first = renderAt('/entrenador/programas/p-1');
    await screen.findByDisplayValue('Original');
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Mis cambios' } });
    first.unmount();
    mockedApi.get.mockResolvedValue({
      data: { ...original, name: 'Otra edición', updatedAt: '2026-11-11T11:00:00Z' },
    });
    mockedApi.post.mockImplementation((_url: string, body: unknown) =>
      Promise.resolve({ data: { ...(body as Program), id: 'p-2' } }),
    );
    renderAt('/entrenador/programas/p-1');
    await screen.findByDisplayValue('Mis cambios');
    expect(screen.getByRole('button', { name: 'Guardar borrador' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar como nuevo borrador' }));
    await waitFor(() =>
      expect(mockedApi.post).toHaveBeenCalledWith(
        '/coach/programs',
        expect.objectContaining({ name: 'Mis cambios', updatedAt: null, status: 'DRAFT' }),
      ),
    );
    expect(mockedApi.put).not.toHaveBeenCalled();
  });

  it('keeps the draft and its problems in the bar, so typing does not push the form down', async () => {
    const { container } = renderAt('/entrenador/programas/nuevo');
    const editor = container.querySelector('.program-editor')!;
    const before = editor.children.length;
    fireEvent.change(screen.getByLabelText(/^Notas para/), { target: { value: 'Calienta' } });
    const bar = editor.querySelector<HTMLElement>(':scope > header')!;
    expect(within(bar).getByText('Borrador sin guardar')).toBeTruthy();
    expect(within(bar).getByText('Ponle un nombre.')).toBeTruthy();
    expect(editor.children.length).toBe(before);
    fireEvent.click(within(bar).getByRole('button', { name: 'Descartar cambios locales' }));
    await waitFor(() => expect(within(bar).queryByText('Borrador sin guardar')).toBeNull());
  });

  it('does not save an invalid program', async () => {
    renderAt('/entrenador/programas/nuevo');
    fireEvent.click(screen.getByRole('button', { name: 'Añadir entrenamiento el martes' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    expect(await screen.findByText('Ponle un nombre.')).toBeDefined();
    expect(mockedApi.post).not.toHaveBeenCalled();
  });

  it('edits an existing program with PUT', async () => {
    const existing: Program = {
      id: 'p-1',
      name: 'Fuerza',
      notes: null,
      weeks: 2,
      days: [
        {
          week: 1,
          dayIndex: 1,
          name: 'Torso',
          notes: null,
          exercises: [newExercise('squat', 'Sentadilla')],
        },
      ],
    };
    mockedApi.get.mockResolvedValue({ data: existing });
    mockedApi.put.mockImplementation((_url: string, body: unknown) =>
      Promise.resolve({ data: { ...(body as Program), id: 'p-1' } }),
    );
    renderAt('/entrenador/programas/p-1');

    expect(await screen.findByLabelText('Nombre del día (Lunes)')).toHaveValue('Torso');
    chooseOption(screen.getByLabelText('Copiar la semana 1 a'), '2');
    fireEvent.click(screen.getByRole('button', { name: 'Copiar semana 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));

    await waitFor(() => expect(mockedApi.put).toHaveBeenCalledTimes(1));
    const [url, body] = mockedApi.put.mock.calls[0] as [string, Program];
    expect(url).toBe('/coach/programs/p-1');
    expect(body.days.map((d) => d.week)).toEqual([1, 2]);
  });
});

describe('individual program adaptation', () => {
  const path = '/entrenador/atletas/l1/programas/a1/adaptar';
  const program: Program = {
    ...emptyProgram(),
    id: 'copy1',
    name: 'Fuerza original',
    status: 'READY',
    updatedAt: '2026-11-11T10:00:00Z',
    days: [
      {
        week: 1,
        dayIndex: 1,
        name: 'Torso',
        notes: null,
        exercises: [newExercise('bench-press', 'Press banca')],
      },
    ],
  };
  const local = (days: number) => format(addDays(new Date(), days), 'yyyy-MM-dd');
  function setup(editTraining = true, plan = program, startDate = local(0), more: object[] = []) {
    mockedApi.get.mockImplementation((url: string) =>
      Promise.resolve({
        data: url.endsWith('/plan')
          ? plan
          : url.endsWith('/programs')
            ? [{ id: 'a1', weeks: plan.weeks, startDate, status: 'ACTIVE' }, ...more]
            : url.endsWith('/powerlifting')
              ? { profile: { enabled: false } }
              : {
                  linkId: 'l1',
                  client: { name: 'Ana', email: 'ana@example.test' },
                  permissions: { training: true, editTraining },
                },
      }),
    );
  }

  it('recovers an adaptation after a conflicting publication and only publishes for that client', async () => {
    setup();
    vi.mocked(confirmAction).mockResolvedValue(true);
    mockedApi.post.mockRejectedValueOnce({
      response: { data: { error: 'Esta asignación ya ha terminado.' } },
    });
    const first = renderAt(path);
    await screen.findByDisplayValue('Fuerza original');
    expect(screen.queryByRole('button', { name: 'Guardar borrador' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Fuerza para Ana' } });
    fireEvent.change(screen.getByLabelText('Repeticiones de la serie 1'), {
      target: { value: '5' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Publicar adaptación' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Esta asignación ya ha terminado');
    first.unmount();
    renderAt(path);
    await screen.findByDisplayValue('Fuerza para Ana');
    expect(screen.getByLabelText('Repeticiones de la serie 1')).toHaveValue('5');
    mockedApi.post.mockResolvedValueOnce({ data: { id: 'a2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Publicar adaptación' }));
    await screen.findByText('Ficha del atleta');
    expect(mockedApi.post).toHaveBeenLastCalledWith('/coach/clients/l1/programs/a1/adapt', {
      program: expect.objectContaining({ name: 'Fuerza para Ana', status: 'READY' }),
      startDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
    expect(mockedApi.put).not.toHaveBeenCalled();
  });

  it('requires a valid start date and confirmation before replacing the active assignment', async () => {
    setup();
    const confirm = vi.mocked(confirmAction).mockResolvedValue(false);
    renderAt(path);
    await screen.findByDisplayValue('Fuerza original');
    fireEvent.click(screen.getByRole('button', { name: 'Publicar adaptación' }));
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({ description: expect.stringContaining('continúa hasta esa fecha') }),
    );
    expect(mockedApi.post).not.toHaveBeenCalled();
    // El selector no deja ir a meses pasados ni elegir una fecha anterior a hoy.
    expect(() =>
      chooseDate(screen.getByLabelText(/^Empieza la nueva versión el/), '2000-01-01'),
    ).toThrow(/fuera del selector/);
    expect(mockedApi.post).not.toHaveBeenCalled();
  });

  const long: Program = {
    ...program,
    weeks: 3,
    days: [1, 2, 3].map((week) => ({ ...program.days[0], week, dayIndex: 7, name: `S${week}` })),
  };
  it('says that a week published by hand inside the adaptation gives way to it', async () => {
    const own = { ownWeek: true, weeks: 1, status: 'SCHEDULED' };
    setup(true, long, local(0), [
      { ...own, id: 'w2', startDate: local(7) },
      { ...own, id: 'w9', startDate: local(63) },
    ]);
    const confirm = vi.mocked(confirmAction).mockResolvedValue(false);
    renderAt(path);
    await screen.findByDisplayValue('Fuerza original');
    fireEvent.click(screen.getByRole('button', { name: 'Publicar adaptación' }));
    expect(confirm.mock.lastCall![0].description).toContain(
      'También la semana que publicaste aparte.',
    );
  });
  it('goes on from the week it is in instead of starting again', async () => {
    setup(true, long, local(-7));
    const confirm = vi.mocked(confirmAction).mockResolvedValue(true);
    mockedApi.post.mockResolvedValueOnce({ data: { id: 'a2' } });
    renderAt(path);
    await screen.findByDisplayValue('Fuerza original');
    fireEvent.click(screen.getByRole('button', { name: 'Publicar adaptación' }));
    await screen.findByText('Ficha del atleta');
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({ description: expect.stringContaining('Sigue por la semana 2') }),
    );
    const sent = mockedApi.post.mock.lastCall![1] as { program: Program };
    expect(sent.program.weeks).toBe(2);
    expect(sent.program.days.map((day) => [day.week, day.name])).toEqual([
      [1, 'S2'],
      [2, 'S3'],
    ]);
  });

  it('keeps the start of a program still to come, whole', async () => {
    setup(true, long, local(9));
    vi.mocked(confirmAction).mockResolvedValue(true);
    mockedApi.post.mockResolvedValueOnce({ data: { id: 'a2' } });
    renderAt(path);
    await screen.findByDisplayValue('Fuerza original');
    fireEvent.click(screen.getByRole('button', { name: 'Publicar adaptación' }));
    await screen.findByText('Ficha del atleta');
    expect(mockedApi.post).toHaveBeenLastCalledWith('/coach/clients/l1/programs/a1/adapt', {
      program: expect.objectContaining({ weeks: 3 }),
      startDate: local(9),
    });
  });

  it('hides the editor when prescribing permission has been revoked', async () => {
    setup(false);
    renderAt(path);
    expect(await screen.findByRole('alert')).toHaveTextContent('Necesitas permiso');
    expect(screen.queryByRole('button', { name: 'Publicar adaptación' })).not.toBeInTheDocument();
  });
});
