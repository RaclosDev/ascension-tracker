import { act, cleanup, render, screen, fireEvent, within } from '@testing-library/react';
import { lazy } from 'react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import Layout from '../components/Layout';

const { querySpy } = vi.hoisted(() => ({
  querySpy: vi.fn(() => ({
    data: {} as object | null,
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  })),
}));
vi.mock('@tanstack/react-query', () => ({
  useQuery: querySpy,
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  queryOptions: (options: unknown) => options,
  infiniteQueryOptions: (options: unknown) => options,
}));
vi.mock('../components/workout/ActiveWorkoutBanner', () => ({ ActiveWorkoutBanner: () => null }));
vi.mock('../hooks/workout/use-workout-outbox', () => ({ useWorkoutOutbox: () => undefined }));
vi.mock('../components/ReauthGate', () => ({ default: () => null, ReauthGate: () => null }));
vi.mock('../lib/workout/store', () => ({
  useWorkoutStore: (select: (state: { active: { startedAt: number } }) => unknown) =>
    select({ active: { startedAt: 0 } }),
}));
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { name: 'test user', email: 'test@example.com' } }),
}));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('ticks the visible clock without rendering the layout and its queries again', () => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  querySpy.mockClear();
  render(
    <MemoryRouter initialEntries={['/workout']}>
      <Layout />
    </MemoryRouter>,
  );
  const initialRenders = querySpy.mock.calls.length;
  for (let i = 0; i < 4; i++)
    act(() => {
      vi.advanceTimersByTime(500);
    });
  expect(screen.getByText('00:02')).toBeInTheDocument();
  expect(querySpy.mock.calls.length - initialRenders).toBe(0);
});

it('shows settings failure with retry instead of onboarding when stale data is null', () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  const refetch = vi.fn();
  querySpy.mockReturnValueOnce({
    data: null,
    isLoading: false,
    isError: true,
    isFetching: false,
    refetch,
  });
  render(
    <MemoryRouter initialEntries={['/utilities']}>
      <Layout />
    </MemoryRouter>,
  );
  expect(screen.getByRole('alert')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect(refetch).toHaveBeenCalledOnce();
});

it('shows the session avatar in the mobile header and opens settings from it', () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  render(
    <MemoryRouter initialEntries={['/']}>
      <Layout />
    </MemoryRouter>,
  );
  const avatar = screen.getByRole('button', { name: 'Cuenta y ajustes' });
  expect(avatar).toHaveTextContent('T');
  expect(screen.getAllByText('Ascension')).toHaveLength(2);
});

it('lights the tab with the tap, before its screen is there', () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  const Slow = lazy(() => new Promise<never>(() => {}));
  render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route path="dashboard" element={<p>Pantalla de inicio</p>} />
          <Route path="tracking" element={<Slow />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
  const tab = (name: string) =>
    within(screen.getByRole('navigation', { name: 'Navegación inferior' })).getByRole('button', {
      name,
    });
  expect(tab('Inicio')).toHaveAttribute('aria-current', 'page');
  fireEvent.click(tab('Seguimiento'));
  expect(tab('Seguimiento')).toHaveAttribute('aria-current', 'page');
  expect(tab('Inicio')).not.toHaveAttribute('aria-current');
});

it('goes back with the tab of the screen it goes back to', async () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  let back = () => {};
  const Tracking = () => {
    const navigate = useNavigate();
    back = () => void navigate(-1);
    return <p>Pantalla de seguimiento</p>;
  };
  render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route path="dashboard" element={<p>Pantalla de inicio</p>} />
          <Route path="tracking" element={<Tracking />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
  const nav = within(screen.getByRole('navigation', { name: 'Navegación inferior' }));
  fireEvent.click(nav.getByRole('button', { name: 'Seguimiento' }));
  await screen.findByText('Pantalla de seguimiento');
  act(() => back());
  await screen.findByText('Pantalla de inicio');
  expect(nav.getByRole('button', { name: 'Inicio' })).toHaveAttribute('aria-current', 'page');
});
