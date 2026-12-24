import { beforeEach, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import api from '@/api/client';
import { useRepeatWeek } from '@/lib/coach/blocks';
import { useProgramWeeks, type SavedWeek } from '@/lib/coach/weeks';

vi.mock('@/api/client', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);
beforeEach(() => vi.clearAllMocks());

it('a week that changes hands midweek holds the days of both programs', async () => {
  const plan = (id: string, startDate: string, effectiveUntil: string | null) => ({
    id,
    sourceProgramId: 'lib',
    programName: id,
    weeks: 2,
    startDate,
    effectiveUntil,
    status: 'SCHEDULED',
    endedAt: null,
    createdAt: startDate,
  });
  const days = (name: string) =>
    [1, 2].flatMap((week) =>
      [1, 3, 5].map((dayIndex) => ({ week, dayIndex, name, notes: null, exercises: [] })),
    );
  vi.mocked(api.get).mockImplementation(async (url) => ({
    data: url.endsWith('/plan')
      ? { name: 'P', notes: null, weeks: 2, days: days(url.includes('/new/') ? 'Nueva' : 'Vieja') }
      : [plan('new', '2027-01-06', null), plan('old', '2026-12-28', '2027-01-06')],
  }));
  const { result } = renderHook(() => useProgramWeeks('l1'), { wrapper });
  await waitFor(() => expect(result.current.loading).toBe(false));
  const names = (week: string) =>
    result.current.find(week)?.program.days.map((day) => `${day.dayIndex} ${day.name}`);
  expect(names('2026-12-28')).toEqual(['1 Vieja', '3 Vieja', '5 Vieja']);
  expect(names('2027-01-04')).toEqual(['1 Vieja', '3 Nueva', '5 Nueva']);
  expect(names('2027-01-11')).toEqual(['1 Nueva', '3 Nueva', '5 Nueva']);
});

it('repeating a week says which version of each target was on screen', async () => {
  vi.mocked(api.post).mockResolvedValue({ data: [] });
  const { result } = renderHook(() => useRepeatWeek('l1'), { wrapper });
  const week = (weekStart: string, version: number) => ({ weekStart, version }) as SavedWeek;
  await result.current.mutateAsync({
    source: '2027-01-04',
    targets: [week('2027-01-11', 3), week('2027-01-18', 0)],
  });
  expect(api.post).toHaveBeenCalledWith('/coach/clients/l1/block/repeat', {
    source: '2027-01-04',
    targets: ['2027-01-11', '2027-01-18'],
    expectedVersions: { '2027-01-11': 3, '2027-01-18': 0 },
  });
});
