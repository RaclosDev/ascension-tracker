import { confirmAction } from '../lib/confirmation';
vi.mock('../lib/confirmation', () => ({ confirmAction: vi.fn().mockResolvedValue(true) }));
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { ReactNode } from 'react';
import api from '../api/client';
import InvitationPage from '../pages/InvitationPage';
import { HomeRedirect, RememberInvitation } from '../components/coach/InvitationRedirects';
import { SettingsCoachSection } from '../components/settings/SettingsCoachSection';
import { peekPendingInvitation, rememberPendingInvitation } from '../lib/coach/api';
import CoachClientPage from '../pages/CoachClientPage';
import CoachClientWeeklyWorkoutsPage from '../pages/CoachClientWeeklyWorkoutsPage';
import type { CompletedWorkout, Exercise } from '../lib/workout/types';
import { chooseDate, chooseOption } from './selectMenu';

vi.mock('../api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { name: 'Ana', email: 'ana@example.com' } }),
}));
vi.mock('../lib/workout/catalog-query', () => ({
  useExerciseCatalog: () => ({ data: [] }),
}));
vi.mock('../components/coach/metrics/MetricsWeightChart', () => ({
  default: (props: { entries: unknown[] }) => (
    <div data-testid="weight-charts" data-points={props.entries.length} />
  ),
}));
vi.mock('../components/workout/heatmap', () => ({
  ActivityHeatmap: ({ history }: { history: CompletedWorkout[] }) => (
    <div data-testid="activity-heatmap" data-workouts={history.length} />
  ),
}));
vi.mock('../components/workout/body-heatmap', () => ({
  BodyHeatmap: ({ customExercises = [] }: { customExercises?: Exercise[] }) => (
    <div data-testid="body-heatmap" data-custom={customExercises.length} />
  ),
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const TOKEN = 'a'.repeat(43);
const coach = { name: 'Laura Coach', email: 'laura@example.com', picture: null };
const mockedApi = vi.mocked(api);

function renderAt(path: string, routes: ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>{routes}</Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** What the server answers about the invitation: the token goes in the body, never in the address. */
const serveInvitation = (preview: object) =>
  mockedApi.post.mockImplementation(async (url: string) => ({
    data: url === '/coaching/invitations/preview' ? preview : {},
  }));

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  localStorage.clear();
});
afterEach(cleanup);

describe('InvitationPage', () => {
  const routes = (
    <>
      <Route path="/invitacion/:token?" element={<InvitationPage />} />
      <Route path="/settings" element={<p>ajustes</p>} />
    </>
  );

  it('shares nothing by default and sends only the chosen scopes', async () => {
    serveInvitation({ coach, expiresAt: '2026-11-12T00:00:00Z', alreadyLinked: false });
    renderAt(`/invitacion/${TOKEN}`, routes);

    expect(await screen.findByText('Laura Coach')).toBeDefined();
    const accept = screen.getByRole('button', { name: 'Aceptar' }) as HTMLButtonElement;
    expect(accept.disabled).toBe(true);
    expect(screen.getAllByRole('checkbox').every((box) => !(box as HTMLInputElement).checked)).toBe(
      true,
    );

    fireEvent.click(screen.getByRole('checkbox', { name: /Cuerpo/ }));
    expect(accept.disabled).toBe(false);
    fireEvent.click(accept);

    await waitFor(() =>
      expect(mockedApi.post).toHaveBeenCalledWith('/coaching/invitations/accept', {
        token: TOKEN,
        permissions: {
          training: false,
          nutrition: false,
          body: true,
          editTraining: false,
          editNutrition: false,
        },
      }),
    );
    expect(await screen.findByText('ajustes')).toBeDefined();
  });

  it('warns when a shared scope belongs to a module the client switched off', async () => {
    serveInvitation({ coach, expiresAt: '2026-11-12T00:00:00Z', alreadyLinked: false });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(['settings'], { appModules: 'TRAINING' });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[`/invitacion/${TOKEN}`]}>
          <Routes>{routes}</Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await screen.findByText('Laura Coach');
    fireEvent.click(screen.getByRole('checkbox', { name: /Entrenamiento/ }));
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: /^Nutrición/ }));
    expect(screen.getByRole('status').textContent).toContain('Tienes desactivado Nutrición');
  });

  it('only lets the coach prescribe when training is shared', async () => {
    serveInvitation({ coach, expiresAt: '2026-11-12T00:00:00Z', alreadyLinked: false });
    renderAt(`/invitacion/${TOKEN}`, routes);

    const edit = (await screen.findByRole('checkbox', {
      name: /Pautar entrenamiento/,
    })) as HTMLInputElement;
    expect(edit.disabled).toBe(true);
    const training = screen.getByRole('checkbox', { name: /^Entrenamiento/ });
    fireEvent.click(training);
    expect(edit.disabled).toBe(false);
    fireEvent.click(edit);
    fireEvent.click(training);
    expect(edit.checked).toBe(false);
    fireEvent.click(training);
    fireEvent.click(edit);
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar' }));

    await waitFor(() =>
      expect(mockedApi.post).toHaveBeenCalledWith('/coaching/invitations/accept', {
        token: TOKEN,
        permissions: {
          training: true,
          nutrition: false,
          body: false,
          editTraining: true,
          editNutrition: false,
        },
      }),
    );
  });

  it('opens a link with the token after the # and never puts it in a request address', async () => {
    serveInvitation({ coach, expiresAt: '2026-11-12T00:00:00Z', alreadyLinked: false });
    renderAt(`/invitacion#${TOKEN}`, routes);
    await screen.findByText('Laura Coach');
    expect(mockedApi.post).toHaveBeenCalledWith('/coaching/invitations/preview', { token: TOKEN });
    expect(mockedApi.get.mock.calls.some(([url]) => String(url).includes(TOKEN))).toBe(false);
  });

  it('still works with a server that only knows the old address', async () => {
    mockedApi.post.mockRejectedValue({ response: { status: 405 } });
    mockedApi.get.mockResolvedValue({
      data: { coach, expiresAt: '2026-11-12T00:00:00Z', alreadyLinked: false },
    });
    renderAt(`/invitacion/${TOKEN}`, routes);
    expect(await screen.findByText('Laura Coach')).toBeDefined();
  });

  it('shows the server message for an invalid invitation', async () => {
    mockedApi.post.mockRejectedValue({
      response: { data: { error: 'Invitación no válida o caducada' } },
    });
    renderAt(`/invitacion/${TOKEN}`, routes);
    expect(await screen.findByText('Invitación no válida o caducada')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Aceptar' })).toBeNull();
  });

  it('does not offer to accept again when already linked', async () => {
    serveInvitation({ coach, expiresAt: '2026-11-12T00:00:00Z', alreadyLinked: true });
    renderAt(`/invitacion/${TOKEN}`, routes);
    expect(await screen.findByText(/Ya estás vinculado con Laura Coach/)).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Aceptar' })).toBeNull();
  });
});

describe('pending invitation across sign-in', () => {
  it('remembers a valid invitation while signed out and opens it after sign-in', async () => {
    renderAt(
      `/invitacion/${TOKEN}`,
      <>
        <Route path="/invitacion/:token?" element={<RememberInvitation />} />
        <Route path="/login" element={<p>landing</p>} />
      </>,
    );
    expect(await screen.findByText('landing')).toBeDefined();
    expect(peekPendingInvitation()).toBe(TOKEN);
    cleanup();

    renderAt(
      '/login',
      <>
        <Route path="/login" element={<HomeRedirect />} />
        <Route path="/invitacion/:token?" element={<p>invitación abierta</p>} />
        <Route path="/dashboard" element={<p>dashboard</p>} />
      </>,
    );
    expect(await screen.findByText('invitación abierta')).toBeDefined();
  });

  it('ignores malformed tokens and goes to the dashboard', async () => {
    renderAt(
      '/invitacion/not-a-token',
      <>
        <Route path="/invitacion/:token?" element={<RememberInvitation />} />
        <Route path="/login" element={<HomeRedirect />} />
        <Route path="/dashboard" element={<p>dashboard</p>} />
      </>,
    );
    expect(await screen.findByText('dashboard')).toBeDefined();
    expect(peekPendingInvitation()).toBeNull();
  });

  it('keeps the invitation across tabs but forgets it once it expires', () => {
    rememberPendingInvitation(TOKEN);
    expect(localStorage.getItem('ascension:pending-invitation')).toContain(TOKEN);
    localStorage.setItem(
      'ascension:pending-invitation',
      JSON.stringify({ token: TOKEN, expiresAt: Date.now() - 1 }),
    );
    expect(peekPendingInvitation()).toBeNull();
  });

  it('clears the pending invitation once it is on screen', async () => {
    rememberPendingInvitation(TOKEN);
    serveInvitation({ coach, expiresAt: '2026-11-12T00:00:00Z', alreadyLinked: false });
    renderAt(
      `/invitacion/${TOKEN}`,
      <Route path="/invitacion/:token?" element={<InvitationPage />} />,
    );
    await screen.findByText('Laura Coach');
    expect(peekPendingInvitation()).toBeNull();
  });

  it('keeps the invitation and offers to retry when the server cannot be asked', async () => {
    mockedApi.post.mockRejectedValueOnce({ response: { status: 503, data: {} } });
    renderAt(
      `/invitacion/${TOKEN}`,
      <Route path="/invitacion/:token?" element={<InvitationPage />} />,
    );

    const retry = await screen.findByRole('button', { name: 'Reintentar' });
    expect(screen.queryByText(/no es válida/)).toBeNull();
    expect(peekPendingInvitation()).toBe(TOKEN);

    serveInvitation({ coach, expiresAt: '2026-11-12T00:00:00Z', alreadyLinked: false });
    fireEvent.click(retry);
    expect(await screen.findByText('Laura Coach')).toBeDefined();
    expect(peekPendingInvitation()).toBeNull();
  });

  it('forgets an invitation the server refuses', async () => {
    rememberPendingInvitation(TOKEN);
    mockedApi.post.mockRejectedValueOnce({
      response: { status: 404, data: { error: 'Invitación no válida o caducada' } },
    });
    renderAt(
      `/invitacion/${TOKEN}`,
      <Route path="/invitacion/:token?" element={<InvitationPage />} />,
    );
    expect(await screen.findByText('Invitación no válida o caducada')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull();
    expect(peekPendingInvitation()).toBeNull();
  });
});

describe('SettingsCoachSection', () => {
  const link = {
    linkId: 'link-1',
    coach,
    permissions: {
      training: true,
      nutrition: false,
      body: true,
      editTraining: true,
      editNutrition: false,
    },
    since: '2026-11-01T10:00:00Z',
  };

  function mockSection() {
    mockedApi.get.mockImplementation((url: string) =>
      Promise.resolve({
        data:
          url === '/coaching/coaches'
            ? [link]
            : [
                {
                  coach,
                  action: 'VIEW_WEIGHT',
                  date: '2026-11-04',
                  lastAt: '2026-11-04T09:00:00Z',
                  hits: 3,
                },
              ],
      }),
    );
  }

  it('updates what is shared with a coach', async () => {
    mockSection();
    mockedApi.patch.mockResolvedValue({ data: undefined });
    renderAt('/', <Route path="/" element={<SettingsCoachSection />} />);

    fireEvent.click(await screen.findByRole('checkbox', { name: /Nutrición/ }));
    await waitFor(() =>
      expect(mockedApi.patch).toHaveBeenCalledWith('/coaching/coaches/link-1', {
        training: true,
        nutrition: true,
        body: true,
        editTraining: true,
        editNutrition: false,
      }),
    );
    // One row per day: the coach, and what they opened that day.
    fireEvent.click(screen.getByRole('button', { name: 'Qué ha consultado' }));
    expect(document.querySelector('.access-day')?.textContent).toMatch(/Laura Coach.*Peso/);
  });

  it('drops the prescribing permission along with training', async () => {
    mockSection();
    mockedApi.patch.mockResolvedValue({ data: undefined });
    renderAt('/', <Route path="/" element={<SettingsCoachSection />} />);

    fireEvent.click(await screen.findByRole('checkbox', { name: /^Entrenamiento/ }));
    await waitFor(() =>
      expect(mockedApi.patch).toHaveBeenCalledWith('/coaching/coaches/link-1', {
        training: false,
        nutrition: false,
        body: true,
        editTraining: false,
        editNutrition: false,
      }),
    );
  });

  it('does not allow unsharing everything', async () => {
    mockSection();
    link.permissions = {
      training: false,
      nutrition: false,
      body: true,
      editTraining: false,
      editNutrition: false,
    };
    renderAt('/', <Route path="/" element={<SettingsCoachSection />} />);

    fireEvent.click(await screen.findByRole('checkbox', { name: /Cuerpo/ }));
    expect(mockedApi.patch).not.toHaveBeenCalled();
  });
});

describe('CoachClientPage', () => {
  const clientLink = {
    linkId: 'link-9',
    client: { name: 'Ana Atleta', email: 'ana@example.com', picture: null },
    permissions: {
      training: true,
      nutrition: true,
      body: true,
      editTraining: false,
      editNutrition: false,
    },
    since: '2026-11-01T10:00:00Z',
  };
  const workout = {
    id: 'w-1',
    name: 'Pecho',
    startedAt: Date.parse('2026-11-03T10:00:00Z'),
    finishedAt: Date.parse('2026-11-03T11:00:00Z'),
    exercises: [
      { id: 'we-1', exerciseId: 'custom-1', sets: [] },
      { id: 'we-2', exerciseId: 'given-1', sets: [] },
    ],
  };

  function mockClient(permissions = clientLink.permissions) {
    const base = '/coach/clients/link-9/';
    const responses: Record<string, unknown> = {
      'weights/dashboard': { currentWeight: 80, currentWeeklyAverage: 80.2 },
      weights: [
        { id: 1, date: '2026-11-02', weight: 80.4 },
        { id: 2, date: '2026-11-04', weight: 80 },
      ],
      'weights/weekly': [{ weekStart: '2026-11-02', average: 80.2, delta: -0.3 }],
      'steps/weekly': [],
      'workouts?page=0&size=15&origin=ALL&search=': {
        content: [workout],
        totalPages: 1,
        totalElements: 1,
      },
      'workouts/w-1/comment': { text: '' },
      'workouts/stats': {
        totalWorkouts: 1,
        totalDurationSeconds: 3600,
        totalVolume: 0,
        totalSets: 0,
      },
      'workouts/custom-exercises': [{ id: 'custom-1', name: 'Press inclinado en polea' }],
      'workouts/given-exercises': [{ id: 'given-1', name: 'Press Larsen', muscle: null }],
      targets: { kcal: 2200 },
      'nutrition/calories/weekly': [],
      programs: [
        {
          id: 'a-1',
          programId: 'copy-1',
          sourceProgramId: 'p-1',
          programName: 'Fuerza',
          weeks: 4,
          startDate: '2026-11-02',
          status: 'ACTIVE',
          createdAt: '2026-11-01T10:00:00Z',
          endedAt: null,
        },
      ],
    };
    mockedApi.get.mockImplementation((url: string) => {
      if (url === '/coach/clients/link-9')
        return Promise.resolve({ data: { ...clientLink, permissions } });
      if (url === '/coach/profile') return Promise.resolve({ data: { coach: true } });
      if (url === '/coach/programs')
        return Promise.resolve({
          data: [{ id: 'p-2', name: 'Hipertrofia', weeks: 6, dayCount: 4, updatedAt: '' }],
        });
      if (url === '/coach/programs/p-2')
        return Promise.resolve({
          data: {
            id: 'p-2',
            name: 'Hipertrofia',
            notes: null,
            weeks: 6,
            days: [],
            status: 'READY',
            updatedAt: '2026-11-11T10:00:00Z',
          },
        });
      const path = url.startsWith(base) ? url.slice(base.length) : url;
      if (path.startsWith('workouts/recent?since=')) return Promise.resolve({ data: [workout] });
      if (path.startsWith('nutrition/logs?date=')) {
        return Promise.resolve({
          data: [
            { id: 1, product: 'Arroz', quantity: 100, kcal: 350, protein: 7, carbs: 77, fat: 1 },
          ],
        });
      }
      if (path in responses) return Promise.resolve({ data: responses[path] });
      return Promise.reject(new Error(`unexpected ${url}`));
    });
  }

  const routes = <Route path="/entrenador/atletas/:linkId" element={<CoachClientPage />} />;

  it('shows the real charts and the names of the exercises of the client and of the coach', async () => {
    mockClient();
    // The history and its charts sit under «Entrenos hechos», beside the weeks it summarises.
    renderAt(
      '/entrenador/atletas/link-9/entrenos',
      <>
        {routes}
        <Route
          path="/entrenador/atletas/:linkId/entrenos/:workoutId?"
          element={<CoachClientWeeklyWorkoutsPage />}
        />
      </>,
    );
    // The list of sessions and the totals are modes of the same screen.
    fireEvent.click(await screen.findByRole('button', { name: 'Historial' }));
    // A session's detail loads when it is opened.
    await waitFor(() => expect(document.querySelector('.tr-history details')).not.toBeNull(), {
      timeout: 10000,
    });
    const session = document.querySelector<HTMLDetailsElement>('.tr-history details')!;
    session.open = true;
    fireEvent(session, new Event('toggle'));
    expect(
      await screen.findByText('1. Press inclinado en polea', {}, { timeout: 10000 }),
    ).toBeDefined();
    expect(screen.getByText('2. Press Larsen')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Estadísticas' }));
    expect((await screen.findByTestId('activity-heatmap')).dataset.workouts).toBe('1');
    expect((await screen.findByTestId('body-heatmap')).dataset.custom).toBe('2');
    expect(mockedApi.get.mock.calls.some(([url]) => url.includes('/weights'))).toBe(false);
    expect(mockedApi.get.mock.calls.some(([url]) => url.includes('/nutrition/'))).toBe(false);
    fireEvent.click(screen.getByRole('link', { name: 'Nutrición' }));
    expect(
      await within(await screen.findByRole('region', { name: 'Día abierto' })).findByText('Arroz'),
    ).toBeTruthy();
    // Evolución lives in Progreso → Métricas, a different group of the navigation.
    cleanup();
    renderAt('/entrenador/atletas/link-9?seccion=metricas', routes);
    const weightChart = await screen.findByTestId('weight-charts');
    expect(weightChart.dataset.points).toBe('2');
    // The coach sees the trend and how far the goal is, never the goal weight itself.
    expect(screen.getByRole('progressbar', { name: /objetivo de peso/i })).toBeInTheDocument();
  }, 15000);

  it('only asks for the areas the client shares', async () => {
    mockClient({
      training: false,
      nutrition: false,
      body: true,
      editTraining: false,
      editNutrition: false,
    });
    renderAt('/entrenador/atletas/link-9?seccion=metricas', routes);

    expect(await screen.findByTestId('weight-charts')).toBeDefined();
    const urls = mockedApi.get.mock.calls.map(([url]) => url as string);
    expect(urls.some((url) => url.includes('/workouts'))).toBe(false);
    expect(urls.some((url) => url.includes('/nutrition') || url.endsWith('/targets'))).toBe(false);
    expect(urls.some((url) => url.includes('programs'))).toBe(false);
  });

  it('rejects a direct link to an area the client does not share', async () => {
    mockClient({ ...clientLink.permissions, training: false });
    renderAt('/entrenador/atletas/link-9?seccion=entrenamiento', routes);

    expect(await screen.findByText('Sección no disponible')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Entrenamiento' })).not.toBeInTheDocument();
    // The header asks only for the pending follow-up count, never for the unshared area.
    // (The coach's own settings, for their specialty and wording, are not the client's data.)
    expect(
      mockedApi.get.mock.calls
        .map(([url]) => url)
        .filter((url) => url.startsWith('/coach/clients')),
    ).toEqual(['/coach/clients/link-9', '/coach/clients/link-9/status']);
  });

  it('lists assigned programs but only assigns with the edit permission', async () => {
    mockClient();
    renderAt('/entrenador/atletas/link-9?seccion=entrenamiento', routes);

    expect(await screen.findByText('Fuerza')).toBeDefined();
    expect(screen.getByText(/«Pautar entrenamiento»/)).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Asignar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Terminar Fuerza' })).toBeNull();
  });

  it('assigns a library program from a start date', async () => {
    mockClient({ ...clientLink.permissions, editTraining: true, editNutrition: false });
    mockedApi.post.mockResolvedValue({ data: {} });
    vi.mocked(confirmAction).mockResolvedValue(true);
    renderAt('/entrenador/atletas/link-9?seccion=entrenamiento', routes);

    const select = await screen.findByLabelText('Plantilla');
    await screen.findByRole('menuitemradio', { name: 'Hipertrofia', hidden: true });
    chooseOption(select, 'p-2');
    chooseDate(screen.getByLabelText('Empieza el'), '2026-11-09');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Asignar' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Asignar' }));

    await waitFor(() =>
      expect(mockedApi.post).toHaveBeenCalledWith('/coach/clients/link-9/programs', {
        programId: 'p-2',
        startDate: '2026-11-09',
        programUpdatedAt: '2026-11-11T10:00:00Z',
      }),
    );
    expect(confirmAction).toHaveBeenCalled();
  });
});
