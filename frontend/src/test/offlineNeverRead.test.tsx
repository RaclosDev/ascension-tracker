import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { render, renderHook, screen } from '@testing-library/react';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';

vi.mock('../api/client', () => ({
  default: { get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() },
}));

import { useWorkoutToday } from '../components/dashboard/coachToday';
import { SettingsCoachSection } from '../components/settings/SettingsCoachSection';
import TrackingMetricPage from '../pages/TrackingMetricPage';

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>
    <MemoryRouter>{children}</MemoryRouter>
  </QueryClientProvider>
);

// Without a network a query waits: it neither loads nor fails, and none of these had been read before.
beforeEach(() => {
  onlineManager.setOnline(false);
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
});
afterEach(() => {
  onlineManager.setOnline(true);
  vi.restoreAllMocks();
});

it.each(['weight', 'steps'] as const)(
  'the calendar of %s says there is no connection',
  (metric) => {
    render(<TrackingMetricPage metric={metric} />, { wrapper });
    expect(screen.getByText(/Sin conexión/)).toBeTruthy();
  },
);

it('the home does not make up a day without a session', () => {
  const { result } = renderHook(() => useWorkoutToday(), { wrapper });
  expect(result.current.unknown).toBe(true);
});

it('the settings do not leave the coaches loading for ever', () => {
  render(<SettingsCoachSection />, { wrapper });
  expect(screen.getByText(/Sin conexión/)).toBeTruthy();
  expect(screen.queryByText('Cargando…')).toBeNull();
});
