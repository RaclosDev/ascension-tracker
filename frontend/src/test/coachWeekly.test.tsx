import * as confirmation from '../lib/confirmation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import ClientWeek from '../components/coach/ClientWeek';
import { confirmAction } from '../lib/confirmation';
import api from '../api/client';
import { newExercise, type Program } from '../lib/coach/coachPrograms';
import { adjustProgram } from '../lib/coach/bulkPrescription';
import { type SavedWeek, weekFrom } from '../lib/coach/weeks';
import { recordedPowerSets } from '../lib/powerlifting';
import { clearSessionDrafts } from '../lib/sessionDrafts';

vi.mock('../api/client', () => ({ default: { get: vi.fn(), put: vi.fn(), post: vi.fn() } }));
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { email: 'coach@weekly.test' } }),
}));
vi.mock('../lib/confirmation', () => ({ confirmAction: vi.fn().mockResolvedValue(true) }));
vi.mock('../lib/workout/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/workout/api')>()),
  useCustomExercises: () => ({ data: [] }),
}));
vi.mock('../lib/workout/catalog-query', () => ({ useExerciseCatalog: () => ({ data: [] }) }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
const mocked = vi.mocked(api);
const link = {
  linkId: 'l1',
  client: { name: 'Atleta', email: 'athlete@test', picture: null },
  since: '2026-10-01',
  permissions: {
    training: true,
    nutrition: false,
    body: false,
    editTraining: true,
    editNutrition: false,
  },
};
const previous: Program = {
  id: 'p1',
  name: 'Base',
  notes: 'Semana estable',
  weeks: 1,
  status: 'READY',
  days: [
    {
      week: 1,
      dayIndex: 1,
      name: 'Torso',
      notes: null,
      exercises: [
        {
          ...newExercise('bench', 'Banca'),
          sets: 1,
          targetRpe: 8,
          prescription: {
            load: { mode: 'KG', amount: 50, unit: 'TOTAL' },
            sets: [{ kind: 'TOP', reps: 5, rpe: 8, rir: null, load: null }],
          },
        },
      ],
    },
  ],
};
const assignment = {
  id: 'a1',
  programId: 'p1',
  sourceProgramId: null,
  programName: 'Base',
  weeks: 1,
  startDate: '2026-11-09',
  status: 'ACTIVE' as const,
  createdAt: '2026-11-09',
  endedAt: null,
};
let saved: SavedWeek;
const show = () => showWeek();
function showWeek(week?: string) {
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={[week ? `/?semana=${week}` : '/']}>
        <ClientWeek link={link} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-11T12:00:00Z'));
  sessionStorage.clear();
  clearSessionDrafts();
  saved = {
    linkId: 'l1',
    weekStart: '2026-11-16',
    version: 0,
    assignmentId: null,
    publishedVersion: null,
    updatedAt: null,
    content: {
      program: {
        ...previous,
        id: null,
        name: 'Semana del 2026-11-16',
        days: [],
        notes: null,
        status: 'DRAFT',
      },
      privateNotes: '',
      decision: '',
      intent: 'BUILD',
    },
  };
  mocked.get.mockImplementation(async (url) => ({
    data: url.includes('/weeks/')
      ? saved
      : url.endsWith('/programs/a1/plan')
        ? previous
        : url.endsWith('/clients/l1/programs')
          ? [assignment]
          : [],
  }));
  mocked.put.mockImplementation(async (_url, request) => {
    const value = request as { content: SavedWeek['content'] };
    saved = { ...saved, content: value.content, version: saved.version + 1 };
    return { data: saved };
  });
  mocked.post.mockImplementation(async () => {
    saved = { ...saved, publishedVersion: saved.version, assignmentId: 'new-assignment' };
    return { data: saved };
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
describe('preparación semanal', () => {
  it('copies the previous week, saves private decisions and publishes only its saved version', async () => {
    show();
    await screen.findByRole('heading', { name: /Preparación/ });
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /^Copiar semana anterior/, hidden: true }),
      ).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole('button', { name: /^Copiar semana anterior/, hidden: true }));
    expect(await screen.findByLabelText('Nombre del día (Lunes 16/11)')).toHaveValue('Torso');
    fireEvent.change(screen.getByLabelText('Notas privadas del entrenador'), {
      target: { value: 'Solo para mí' },
    });
    fireEvent.change(screen.getByLabelText('Qué cambias y por qué · solo tú'), {
      target: { value: 'Reducir fatiga' },
    });
    await waitFor(() => expect(screen.getByText(/^Borrador$/)).toBeInTheDocument(), {
      timeout: 4000,
    });
    expect(mocked.put).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Publicar semana' }));
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith('/coach/clients/l1/weeks/2026-11-16/publish', {
        expectedVersion: 1,
      }),
    );
    expect(saved.content.privateNotes).toBe('Solo para mí');
    expect(saved.content.program.days[0].exercises[0].prescription?.load?.amount).toBe(50);
    expect(await screen.findByTitle(/^Semana publicada/)).toHaveTextContent('Publicada');
  }, 15000);
  it('publishes on «Reintentar» when what failed was publishing', async () => {
    show();
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /^Copiar semana anterior/, hidden: true }),
      ).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole('button', { name: /^Copiar semana anterior/, hidden: true }));
    await waitFor(() => expect(screen.getByText(/^Borrador$/)).toBeInTheDocument(), {
      timeout: 4000,
    });
    mocked.post.mockRejectedValueOnce({ response: { status: 500, data: {} } });
    fireEvent.click(screen.getByRole('button', { name: 'Publicar semana' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo publicar');
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByTitle(/^Semana publicada/)).toBeInTheDocument();
    expect(mocked.post).toHaveBeenCalledTimes(2);
  }, 15000);
  const published = () => {
    saved = {
      ...saved,
      version: 1,
      publishedVersion: 1,
      assignmentId: 'given',
      content: { ...saved.content, program: { ...saved.content.program, days: previous.days } },
    };
  };
  it('takes back a published week once it is emptied, and keeps the button as it was otherwise', async () => {
    published();
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Opciones del lunes' }));
    expect(screen.queryByRole('button', { name: 'Retirar semana' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Quitar sesión' }));
    const withdraw = await screen.findByRole('button', { name: 'Retirar semana' });
    mocked.post.mockImplementation(async () => {
      saved = { ...saved, publishedVersion: null, assignmentId: null };
      return { data: null };
    });
    fireEvent.click(withdraw);
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith('/coach/clients/l1/programs/given/end'),
    );
    expect(saved.content.program.days).toEqual([]);
    expect(await screen.findByRole('button', { name: 'Publicar semana' })).toBeDisabled();
  }, 15000);
  it('shows the program the athlete goes back to once the week over it is taken back', async () => {
    const program = { ...assignment, sourceProgramId: 'lib', weeks: 2, startDate: '2026-11-16' };
    published();
    const empty = { ...saved.content, program: { ...saved.content.program, days: [] } };
    saved = { ...saved, version: 5, publishedVersion: 4, content: empty };
    mocked.get.mockImplementation(async (url) => ({
      data: url.includes('/weeks/')
        ? saved
        : url.endsWith('/programs/a1/plan')
          ? { ...previous, weeks: 2 }
          : url.endsWith('/clients/l1/programs')
            ? [program]
            : [],
    }));
    show();
    // Emptied and still published: nothing of the program until it is taken back.
    const withdraw = await screen.findByRole('button', { name: 'Retirar semana' });
    expect(screen.queryByRole('button', { name: /^Lunes 16, Torso/ })).toBeNull();
    mocked.post.mockImplementation(async () => {
      saved = { ...saved, publishedVersion: null, assignmentId: null };
      return { data: null };
    });
    fireEvent.click(withdraw);
    expect(await screen.findByRole('button', { name: 'Publicada' })).toBeDisabled();
    expect(screen.getAllByText('Torso').length).toBeGreaterThan(0);
  }, 15000);
  it('says when the kilos come from an earlier TM, and recalculates them from there', async () => {
    published();
    let outdated = {
      weeks: ['2026-11-16'],
      programs: [{ name: 'Fuerza', weeks: ['2026-11-23', '2026-11-30'] }],
    };
    const read = mocked.get.getMockImplementation()!;
    mocked.get.mockImplementation(async (url, config) =>
      url.endsWith('/block/outdated-loads') ? { data: outdated } : read(url, config),
    );
    mocked.post.mockImplementation(async () => {
      outdated = { weeks: [], programs: [] };
      return { data: null };
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Recalcular' }));
    await waitFor(() =>
      expect(mocked.post).toHaveBeenCalledWith('/coach/clients/l1/block/refresh-loads'),
    );
    const asked = vi.mocked(confirmAction).mock.calls[0][0].description;
    expect(asked).toContain('La semana del 16 nov 2026 y la plantilla «Fuerza» (2 semanas)');
    await waitFor(() => expect(screen.queryByText(/de un TM anterior/)).toBeNull());
  }, 15000);
  const inPercent = (resolvedKg?: number) => [
    {
      ...previous.days[0],
      exercises: [
        {
          ...newExercise('squat', 'Sentadilla'),
          sets: 1,
          prescription: {
            load: null,
            sets: [
              {
                kind: 'WORK' as const,
                reps: 5,
                rpe: 8,
                rir: null,
                load: {
                  mode: 'PERCENT_TM' as const,
                  amount: 70,
                  unit: 'TOTAL' as const,
                  lift: 'squat' as const,
                  increment: 2.5,
                  resolvedKg,
                },
              },
            ],
          },
        },
      ],
    },
  ];
  /** Published at a maximum of 140 that is 150 by now. */
  const outdated = () => {
    published();
    saved.content.program.days = inPercent(97.5);
    const read = mocked.get.getMockImplementation()!;
    mocked.get.mockImplementation(async (url, config) =>
      url.endsWith('/block/outdated-loads')
        ? { data: { weeks: ['2026-11-16'], programs: [] } }
        : url.endsWith('/powerlifting')
          ? { data: { profile: { trainingMax: { squat: 150 } } } }
          : url.endsWith('/clients/l1/programs')
            ? { data: [{ ...assignment, id: 'given', startDate: '2026-11-16' }] }
            : url.endsWith('/plan')
              ? { data: { ...previous, days: inPercent(97.5) } }
              : read(url, config),
    );
  };
  it('stays published, with the kilos the athlete has, while only a private note is written', async () => {
    outdated();
    mocked.put.mockImplementation(async (_url, request) => {
      const { content } = request as { content: SavedWeek['content'] };
      saved = { ...saved, content, version: 2, publishedVersion: 2 };
      return { data: saved };
    });
    show();
    await screen.findByText(/de un TM anterior/);
    fireEvent.change(screen.getByLabelText('Notas privadas del entrenador'), {
      target: { value: 'Vigilar rodilla ' },
    });
    const same = () => {
      expect(screen.getByRole('button', { name: 'Publicada' })).toBeDisabled();
      expect(screen.getByText(/de un TM anterior/)).toBeInTheDocument();
      expect(screen.getAllByText(/97,5/).length).toBeGreaterThan(0);
    };
    same();
    await waitFor(() => expect(mocked.put).toHaveBeenCalledTimes(1), { timeout: 4000 });
    await waitFor(same);
    expect(saved.content.privateNotes).toBe('Vigilar rodilla ');
  }, 15000);
  it('names the kilos that publishing another change moves', async () => {
    outdated();
    show();
    await screen.findByText(/de un TM anterior/);
    fireEvent.change(screen.getByLabelText('Repeticiones de la serie 1'), {
      target: { value: '6' },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Publicar cambios' }));
    await waitFor(() => expect(confirmAction).toHaveBeenCalled());
    const { description } = vi.mocked(confirmAction).mock.calls[0][0];
    expect(description).toMatch(/^Sentadilla: .*5 → .*6/);
    expect(description).toContain('\nSentadilla: 97,5 → 105 kg (TM 150)');
  }, 15000);
  it('keeps a private note on a week left to its template without taking it from there', async () => {
    const template = { ...assignment, sourceProgramId: 'lib', startDate: '2026-11-16' };
    const read = mocked.get.getMockImplementation()!;
    mocked.get.mockImplementation(async (url, config) =>
      url.endsWith('/clients/l1/programs') ? { data: [template] } : read(url, config),
    );
    show();
    await screen.findByRole('button', { name: 'Publicada' });
    fireEvent.change(screen.getByLabelText('Notas privadas del entrenador'), {
      target: { value: 'Viaja el jueves' },
    });
    await waitFor(() => expect(mocked.put).toHaveBeenCalledTimes(1), { timeout: 4000 });
    expect(saved.content.program.days).toEqual([]);
    expect(saved.content.privateNotes).toBe('Viaja el jueves');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Publicada' })).toBeDisabled());
    expect(screen.getAllByText('Torso').length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Notas privadas del entrenador')).toHaveValue('Viaja el jueves');
    expect(screen.queryByText('Sin publicar')).toBeNull();
  }, 15000);
  it('says that the program a running week was published over does not come back these days', async () => {
    vi.setSystemTime(new Date('2026-11-18T12:00:00Z'));
    published();
    const empty = { ...saved.content, program: { ...saved.content.program, days: [] } };
    saved = { ...saved, version: 2, content: empty };
    const lib = { ...assignment, sourceProgramId: 'lib', weeks: 3 };
    const read = mocked.get.getMockImplementation()!;
    mocked.get.mockImplementation(async (url, config) =>
      url.endsWith('/clients/l1/programs')
        ? {
            data: [
              { ...lib, id: 'rest', weeks: 1, startDate: '2026-11-23' },
              {
                ...assignment,
                id: 'given',
                startDate: '2026-11-18',
                createdAt: '2026-11-18T09:00:00Z',
              },
              { ...lib, status: 'ENDED', endedAt: '2026-11-18T09:00:00Z' },
            ],
          }
        : url.endsWith('/plan')
          ? { data: previous }
          : read(url, config),
    );
    showWeek('2026-11-16');
    fireEvent.click(await screen.findByRole('button', { name: 'Retirar semana' }));
    await waitFor(() => expect(confirmAction).toHaveBeenCalled());
    expect(vi.mocked(confirmAction).mock.calls[0][0].description).toContain(
      'La de «Base» no vuelve en los días que quedan: sigue el lunes.',
    );
  }, 15000);
  it.each([
    ['ended when it was published', 'ENDED', '2026-11-10T09:00:00Z', true],
    ['cancelled by itself', 'ENDED', '2026-11-10T10:00:00Z', false],
  ])(
    'says whether the template that began that week comes back: %s',
    async (...given) => {
      const [, status, endedAt, back] = given;
      published();
      const lib = { ...assignment, sourceProgramId: 'lib', weeks: 3, startDate: '2026-11-16' };
      const read = mocked.get.getMockImplementation()!;
      mocked.get.mockImplementation(async (url, config) =>
        url.endsWith('/clients/l1/programs')
          ? {
              data: [
                { ...lib, id: 'rest', weeks: 2, startDate: '2026-11-23' },
                {
                  ...lib,
                  id: 'given',
                  sourceProgramId: null,
                  weeks: 1,
                  ownWeek: true,
                  createdAt: '2026-11-10T09:00:00Z',
                },
                { ...lib, status, endedAt },
              ],
            }
          : url.endsWith('/plan')
            ? { data: previous }
            : read(url, config),
      );
      saved = {
        ...saved,
        version: 2,
        content: { ...saved.content, program: { ...saved.content.program, days: [] } },
      };
      show();
      fireEvent.click(await screen.findByRole('button', { name: 'Retirar semana' }));
      await waitFor(() => expect(confirmAction).toHaveBeenCalled());
      const { description } = vi.mocked(confirmAction).mock.calls[0][0];
      expect(description!.includes('vuelve a tener la de «Base»')).toBe(back);
    },
    15000,
  );
  it('keeps «Publicar» on while it asks, for the focus to come back to it', async () => {
    published();
    let answer: (accepted: boolean) => void = () => undefined;
    vi.mocked(confirmAction).mockImplementationOnce(
      () => new Promise((resolve) => (answer = resolve)),
    );
    show();
    fireEvent.change(await screen.findByLabelText('Comentario para el atleta'), {
      target: { value: 'Otro' },
    });
    const publish = await screen.findByRole('button', { name: 'Publicar cambios' });
    fireEvent.click(publish);
    await waitFor(() => expect(confirmAction).toHaveBeenCalledTimes(1));
    expect(publish).toBeEnabled();
    fireEvent.click(publish);
    expect(confirmAction).toHaveBeenCalledTimes(1);
    answer(false);
  }, 15000);
  it('reads the block again after a week changes, however recent it was', async () => {
    published();
    const block = () => mocked.get.mock.calls.filter(([url]) => url.endsWith('/block')).length;
    show();
    await screen.findByLabelText('Comentario para el atleta');
    await waitFor(() => expect(block()).toBeGreaterThan(0));
    const before = block();
    fireEvent.change(screen.getByLabelText('Comentario para el atleta'), {
      target: { value: 'Otro' },
    });
    await waitFor(() => expect(mocked.put).toHaveBeenCalledTimes(1), { timeout: 4000 });
    await waitFor(() => expect(block()).toBeGreaterThan(before));
  }, 15000);
  it('keeps the local text when another session saves first', async () => {
    show();
    await screen.findByLabelText('Comentario para el atleta');
    fireEvent.change(screen.getByLabelText('Comentario para el atleta'), {
      target: { value: 'Mi descarga' },
    });
    mocked.put.mockImplementation(async () => {
      saved = { ...saved, version: 2, content: { ...saved.content, privateNotes: 'Otra sesión' } };
      throw { response: { status: 409 } };
    });
    await screen.findByText(/Esta semana cambió en otra sesión/, {}, { timeout: 4000 });
    expect(screen.getByLabelText('Comentario para el atleta')).toHaveValue('Mi descarga');
    expect(screen.getByRole('button', { name: 'Publicar semana' })).toBeDisabled();
    expect(
      screen.getByRole('button', { name: 'Descargar ambas versiones completas (JSON)' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Tu comentario: otro texto\s+Notas privadas: otro texto$/),
    ).toBeInTheDocument();

    // Keeping one's own goes on top of the version compared, never forced; and publishes nothing.
    mocked.put.mockReset().mockImplementation(async (_url, body) => ({
      data: { ...saved, version: 3, content: (body as typeof saved).content },
    }));
    const confirm = vi.spyOn(confirmation, 'confirmAction').mockResolvedValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Quedarme con lo mío' }));
    await waitFor(() => expect(mocked.put).toHaveBeenCalledTimes(1), { timeout: 4000 });
    expect(confirm.mock.calls[0][0].description).toContain('Notas privadas: otro texto');
    expect(mocked.put.mock.calls[0][1]).toMatchObject({
      expectedVersion: 2,
      content: { program: { notes: 'Mi descarga' } },
    });
    expect(screen.queryByText(/Esta semana cambió en otra sesión/)).toBeNull();
    confirm.mockRestore();
  }, 15000);
  it('does not read a change made while a dialog was open as someone else’s', async () => {
    show();
    await screen.findByLabelText('Comentario para el atleta');
    fireEvent.change(screen.getByLabelText('Comentario para el atleta'), {
      target: { value: 'Uno' },
    });
    await waitFor(() => expect(mocked.put).toHaveBeenCalledTimes(1), { timeout: 4000 });
    fireEvent.change(screen.getByLabelText('Comentario para el atleta'), {
      target: { value: 'Dos' },
    });
    await waitFor(() => expect(mocked.put).toHaveBeenCalledTimes(2), { timeout: 4000 });
    expect(mocked.put.mock.calls[1][1]).toMatchObject({ expectedVersion: 1 });
    expect(screen.queryByText(/Esta semana cambió en otra sesión/)).not.toBeInTheDocument();
  }, 15000);
  it('adjusts typed doses without parsing free text or altering the copied week', () => {
    const next = adjustProgram(previous, {
      day: null,
      exerciseId: null,
      kg: 2.5,
      percent: 0,
      reps: 1,
      rpe: -1,
      rir: 0,
    });
    expect(next.days[0].exercises[0].prescription?.load?.amount).toBe(52.5);
    expect(next.days[0].exercises[0].prescription?.sets?.[0]).toMatchObject({ reps: 6, rpe: 7 });
    expect(previous.days[0].exercises[0].prescription?.load?.amount).toBe(50);
    expect(
      weekFrom(previous, { ...assignment, startDate: '2026-11-10' }, '2026-11-09').days,
    ).toHaveLength(0);
    expect(
      weekFrom(previous, { ...assignment, endedAt: '2026-11-09T12:00:00Z' }, '2026-11-09').days,
    ).toHaveLength(0);
  });
  it('keeps custom SBD variants out of competition metrics unless explicitly included', () => {
    const history = [
      {
        id: 'w',
        name: 'Torso',
        startedAt: 1,
        finishedAt: 2,
        exercises: [
          {
            id: 'e',
            exerciseId: 'custom',
            notes: '',
            variant: { grip: 'Pausa' },
            sets: [
              {
                id: 's',
                type: 'normal' as const,
                weight: '60',
                reps: '3',
                completed: true,
                rir: '2',
              },
            ],
          },
        ],
      },
    ];
    const mapping = {
      exerciseId: 'custom',
      grip: 'Pausa',
      machine: null,
      lift: 'BENCH' as const,
      kind: 'VARIATION' as const,
    };
    expect(recordedPowerSets(history, [mapping])).toHaveLength(0);
    expect(recordedPowerSets(history, [mapping], true)[0]).toMatchObject({
      lift: 'bench',
      weight: 60,
      rpe: null,
    });
  });
});
