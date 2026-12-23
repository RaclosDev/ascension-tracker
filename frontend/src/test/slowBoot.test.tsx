import { act, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const refresh = vi.hoisted(() => vi.fn());
vi.mock('../api/client', () => ({
  default: { defaults: { headers: { common: {} } } },
  memoryToken: null,
  isTokenValid: () => false,
  setMemoryToken: vi.fn(),
  refreshAccessToken: refresh,
  authBroadcast: null,
  logoutSession: vi.fn(),
  invalidateAuthSession: vi.fn(),
}));
vi.mock('@/lib/workout/account', () => ({
  switchWorkoutAccount: vi.fn().mockResolvedValue(undefined),
  getWorkoutAccount: () => 'ana@example.com',
}));
vi.mock('@/lib/workout/storage', () => ({ registerLegacyWorkoutOwner: vi.fn() }));
vi.mock('@/lib/workout/notifications', () => ({ releasePushDeviceOnLogout: vi.fn() }));

import { AuthProvider, useAuth } from '../context/AuthContext';

const Show = () => {
  const { isReady, user, token } = useAuth();
  return <p>{isReady ? `${user?.name} ${token}` : 'abriendo'}</p>;
};
const open = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthProvider>
        <Show />
      </AuthProvider>
    </QueryClientProvider>,
  );

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.setItem(
    'ascension_cached_user',
    JSON.stringify({ email: 'ana@example.com', name: 'Ana' }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

it('with bad coverage opens in 2.5 s with what is on the device, though the phone says it is online', async () => {
  expect(navigator.onLine).toBe(true);
  refresh.mockReturnValue(new Promise(() => {}));
  open();
  await act(() => vi.advanceTimersByTimeAsync(2_400));
  expect(screen.getByText('abriendo')).toBeInTheDocument();
  await act(() => vi.advanceTimersByTimeAsync(200));
  expect(screen.getByText('Ana offline-session')).toBeInTheDocument();
});

it('takes the session as soon as the slow answer comes', async () => {
  const token = `x.${btoa(JSON.stringify({ email: 'ana@example.com', name: 'Ana' }))}.x`;
  refresh.mockReturnValue(new Promise(() => {}));
  open();
  await act(() => vi.advanceTimersByTimeAsync(3_000));
  await act(async () => {
    window.dispatchEvent(new CustomEvent('token_refresh', { detail: token }));
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(screen.getByText(`Ana ${token}`)).toBeInTheDocument();
});
