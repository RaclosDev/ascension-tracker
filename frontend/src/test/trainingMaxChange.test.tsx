import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { addDays, format } from 'date-fns';
import api from '../api/client';
import ClientPowerlifting from '../components/coach/ClientPowerlifting';
import CoachProgramAdaptPage from '../pages/CoachProgramAdaptPage';
import { confirmAction } from '../lib/confirmation';
import { newExercise, type PrescribedLoad, type Program } from '../lib/coach/coachPrograms';
import { dropKilos, withKilos } from '../lib/coach/prescription';
import { kilosDiff } from '../lib/coach/weekBoard';
import { clearSessionDrafts } from '../lib/sessionDrafts';

vi.mock('../api/client', () => ({
  default: { get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() },
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { email: 'coach@test' } }) }));
vi.mock('../lib/confirmation', () => ({ confirmAction: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const mocked = vi.mocked(api);
beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  clearSessionDrafts();
  vi.mocked(confirmAction).mockResolvedValue(false);
});
afterEach(cleanup);

const percent = (amount: number, extra: Partial<PrescribedLoad> = {}): PrescribedLoad => ({
  mode: 'PERCENT_TM',
  amount,
  unit: 'TOTAL',
  lift: 'bench',
  increment: 2.5,
  ...extra,
});
const given = (amount: number, kg: number, tm: number) =>
  percent(amount, { resolvedKg: kg, referenceKg: tm, referenceDate: '2026-12-01' });
const bench = (load: PrescribedLoad) => ({
  ...newExercise('bench-press', 'Press banca'),
  sets: 1,
  prescription: {
    load: null,
    sets: [{ kind: 'WORK' as const, reps: 5, rpe: null, rir: null, load }],
  },
});
const day = (week: number, load: PrescribedLoad) => ({
  week,
  dayIndex: 7,
  name: 'Banca',
  notes: null,
  exercises: [bench(load)],
});

describe('kilos of a percentage', () => {
  // The same table as aPercentageIsRoundedToThePlates in PublishedLoadsIntegrationTest.
  it.each([
    [100, 82, 2.5, 82.5],
    [142.5, 67.5, 2.5, 95],
    [101.25, 50, 0.5, 50.5],
    [101, 50, 1, 51],
    [97.5, 72.25, 0.5, 70.5],
    [183.75, 87.5, 2.5, 160],
    [100.1, 70, 1, 70],
    [225, 102.5, 2.5, 230],
    [42.5, 12.5, 2.5, 5],
    [115, 97.83, 2.5, 112.5],
  ])('%s kg at %s %% in steps of %s is %s, as the server gives it', (max, amount, step, kg) => {
    const load = percent(amount, { increment: step });
    const shown = withKilos(bench(load), { bench: max }).prescription!.sets![0].load;
    expect(shown?.resolvedKg).toBe(kg);
    const has = percent(amount, { increment: step, resolvedKg: 1 });
    const [line] = kilosDiff([{ before: [day(1, has)], after: [day(1, load)] }], () => max);
    expect(line).toContain(`→ ${String(kg).replace('.', ',')} kg`);
  });

  it('keeps the ones already given until the week is written in', () => {
    const plan = { days: [day(1, given(80, 80, 100))] } as Program;
    const kilos = (p: Program) =>
      withKilos(p.days[0].exercises[0], { bench: 120 }).prescription!.sets![0].load?.resolvedKg;
    expect(kilos(plan)).toBe(80);
    expect(kilos(dropKilos(plan))).toBe(95);
  });
});

const profile = (bench: number | null, version: number, notes = '') => ({
  linkId: 'l1',
  version,
  updatedAt: null,
  profile: {
    enabled: true,
    equipment: 'CLASSIC',
    federation: '',
    trainingMax: { squat: null, bench, deadlift: null },
    marks: [],
    notes,
    exerciseMappings: [],
  },
});

describe('adapting a program after the training max changed', () => {
  const plan: Program = {
    id: 'copy',
    name: 'Fuerza',
    notes: null,
    weeks: 3,
    status: 'READY',
    updatedAt: '2026-12-01T10:00:00Z',
    days: [1, 2, 3].map((week) => day(week, given(80, 80, 100))),
  };
  it.each([
    [120, '95 kg', ['Press de banca: 80 → 95 kg (TM 120)']],
    [100, '80 kg', []],
  ])('with %s kg it shows and tells the kilos it will publish', async (max, shown, told) => {
    mocked.get.mockImplementation(async (url) => ({
      data: url.endsWith('/plan')
        ? plan
        : url.endsWith('/programs')
          ? [
              {
                id: 'a1',
                weeks: 3,
                startDate: format(addDays(new Date(), -7), 'yyyy-MM-dd'),
                status: 'ACTIVE',
              },
            ]
          : url.endsWith('/powerlifting')
            ? profile(max, 1)
            : url.endsWith('/clients/l1')
              ? {
                  linkId: 'l1',
                  client: { name: 'Ana', email: 'ana@example.test' },
                  permissions: { training: true, editTraining: true },
                }
              : [],
    }));
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter initialEntries={['/a/l1/p/a1']}>
          <Routes>
            <Route path="/a/:linkId/p/:assignmentId" element={<CoachProgramAdaptPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await screen.findByDisplayValue('Fuerza');
    expect(screen.getByText(new RegExp(`80 % = ${shown}`))).toHaveTextContent(`TM ${max} kg`);
    fireEvent.click(screen.getByRole('button', { name: 'Publicar adaptación' }));
    await waitFor(() => expect(confirmAction).toHaveBeenCalled());
    const { description } = vi.mocked(confirmAction).mock.calls[0][0];
    if (told.length) expect(description).toContain(told[0]);
    else expect(description).not.toContain('TM');
  });
});

describe('saving a training max', () => {
  let server = profile(100, 1);
  let old: string[] = [];
  const show = () => {
    server = profile(100, 1);
    old = ['2027-02-01'];
    mocked.get.mockImplementation(async (url) => ({
      data: url.endsWith('/powerlifting')
        ? server
        : url.endsWith('/block/outdated-loads')
          ? { weeks: old, programs: [] }
          : [],
    }));
    mocked.put.mockImplementation(async (_url, request) => {
      const { profile: next, expectedVersion } = request as {
        profile: (typeof server)['profile'];
        expectedVersion: number;
      };
      if (expectedVersion !== server.version)
        throw { response: { status: 409, data: { error: 'Ha cambiado' } } };
      server = { ...server, profile: next, version: server.version + 1 };
      return { data: server };
    });
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter>
          <ClientPowerlifting linkId="l1" canEdit />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };
  const write = (from: string, to: string) =>
    fireEvent.change(screen.getByDisplayValue(from), { target: { value: to } });
  const save = () => fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

  it('whose answer was lost is taken as saved on trying again, and asks about the kilos', async () => {
    show();
    await screen.findByDisplayValue('100');
    const put = mocked.put.getMockImplementation()!;
    mocked.put.mockImplementationOnce(async (...request) => {
      await put(...request);
      throw { isAxiosError: true, code: 'ERR_NETWORK' };
    });
    write('100', '120');
    save();
    await screen.findByRole('alert');
    save();
    await waitFor(() => expect(confirmAction).toHaveBeenCalledTimes(1));
    expect(screen.getByText('Sin cambios pendientes.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByDisplayValue('120')).toBeInTheDocument();
  });

  it('over one saved in another tab asks to look at it instead of replacing it', async () => {
    show();
    await screen.findByDisplayValue('100');
    write('100', '120');
    server = profile(110, 2);
    save();
    expect(await screen.findByText(/Existe una versión más reciente/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled();
    expect(confirmAction).not.toHaveBeenCalled();
    expect(server.profile.trainingMax.bench).toBe(110);
    fireEvent.click(screen.getByRole('button', { name: 'Descartar cambios' }));
    expect(screen.getByDisplayValue('110')).toBeInTheDocument();
  });

  it('in another tab is read on coming back to this one', async () => {
    show();
    await screen.findByDisplayValue('100');
    server = profile(110, 2);
    fireEvent(window, new Event('visibilitychange'));
    expect(await screen.findByDisplayValue('110')).toBeInTheDocument();
  });

  it('several times in a row tells each change; emptied and back, only what is old', async () => {
    show();
    await screen.findByDisplayValue('100');
    write('100', '120');
    save();
    await waitFor(() => expect(confirmAction).toHaveBeenCalledTimes(1));
    await screen.findByText('Sin cambios pendientes.');
    write('120', '130');
    save();
    await waitFor(() => expect(confirmAction).toHaveBeenCalledTimes(2));
    expect(vi.mocked(confirmAction).mock.calls[1][0].description).toContain('TM 120 → 130 kg');
    // Refused, nothing was recalculated.
    expect(mocked.post).not.toHaveBeenCalled();
    await screen.findByText('Sin cambios pendientes.');
    vi.mocked(confirmAction).mockResolvedValue(true);
    write('130', '');
    save();
    await waitFor(() => expect(server.version).toBe(4));
    expect(vi.mocked(confirmAction).mock.calls[2][0].title).toBe('Quitar el training max');
    expect(confirmAction).toHaveBeenCalledTimes(3);
    // The first time there is nothing published to recalculate.
    old = [];
    await screen.findByText('Sin cambios pendientes.');
    fireEvent.change(screen.getByLabelText(/Press de banca/), { target: { value: '100' } });
    save();
    await waitFor(() => expect(server.version).toBe(5));
    expect(confirmAction).toHaveBeenCalledTimes(3);
  });
});
