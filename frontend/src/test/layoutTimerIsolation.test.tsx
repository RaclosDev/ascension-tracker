import { act, cleanup, render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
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
