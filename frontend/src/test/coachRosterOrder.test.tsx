import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

vi.mock('../api/client', () => ({ default: { get: vi.fn() } }));

import api from '../api/client';
import { ExerciseStill } from '../components/workout/ExerciseStill';
import { emptySetup } from '../lib/coach/setup';
import { useShowsTraining } from '../lib/coach/terms';
import { useCoachRoster } from '../lib/coach/workspace';

const settings = {
  displayName: 'Coach',
  presentation: '',
  showAccountPhoto: false,
  prefill: false,
  version: 1,
  services: { training: false, nutrition: true, progress: true },
  review: { day: 1, time: '09:00', timeZone: 'Europe/Madrid', paused: false },
  specialty: 'NUTRITION',
};
let answers: Record<string, unknown>;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);
const client = (name: string, training: boolean, reviewed: boolean) => ({
  linkId: name,
  client: { name, email: `${name}@test`, picture: null },
  since: '2026-11-01',
  permissions: { training, nutrition: true, body: true },
  setup: {
    ...emptySetup(),
    services: { training, nutrition: true, progress: true },
    reviewed,
  },
});
const status = (linkId: string) => ({
  linkId,
  level: 'GREEN',
  lastActivity: null,
  weightChange: null,
  pendingReplies: 0,
  signals: [],
});

beforeEach(() => {
  answers = {
    '/coach/clients': [client('Ana', false, true), client('Vera', false, false)],
    '/coach/clients/status': [status('Ana'), status('Vera')],
  };
  vi.mocked(api.get).mockImplementation(async (url) => ({
    data: answers[url] ?? (url.includes('settings') ? settings : { rows: [] }),
  }));
});

it('puts whoever has something of the coach to do before those with nothing pending', async () => {
  const { result } = renderHook(() => useCoachRoster(), { wrapper });
  await waitFor(() => expect(result.current.ready).toBe(true));
  expect(result.current.rows.map((row) => row.link.linkId)).toEqual(['Vera', 'Ana']);
});

it('a nutrition coach sees the training part from the first athlete they train', async () => {
  const none = renderHook(() => useShowsTraining(), { wrapper });
  await waitFor(() => expect(none.result.current).toBe(false));
  answers['/coach/clients'] = [client('Ana', true, true)];
  vi.mocked(api.get).mockClear();
  const one = renderHook(() => useShowsTraining(), { wrapper });
  await waitFor(() => expect(api.get).toHaveBeenCalledWith('/coach/clients'));
  await waitFor(() => expect(one.result.current).toBe(true));
});

it('shows the dumbbell when the picture does not arrive, and tries again with another', () => {
  const { container, rerender } = render(<ExerciseStill src="/a.png" />);
  fireEvent.error(container.querySelector('img')!);
  expect(container.querySelector('img')).toBeNull();
  expect(container.querySelector('svg')).not.toBeNull();
  rerender(<ExerciseStill src="/b.png" />);
  expect(container.querySelector('img')).toHaveAttribute('src', '/b.png');
});
