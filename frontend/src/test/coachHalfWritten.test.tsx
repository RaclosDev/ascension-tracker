import { beforeEach, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { chooseOption } from './selectMenu';

vi.mock('../api/client', () => ({ default: { get: vi.fn(), put: vi.fn(), delete: vi.fn() } }));

import api from '../api/client';
import type { CoachClient } from '../lib/coach/api';
import { clearSessionDrafts } from '../lib/sessionDrafts';
import { setWorkoutAccountIdentity } from '../lib/workout/accountIdentity';
import { ClientSchedule } from '../components/coach/ClientSchedule';
import { CommentBox } from '../components/coach/ProgramSessions';

const show = (ui: ReactNode) =>
  render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
const click = (name: string) =>
  act(async () => fireEvent.click(screen.getByRole('button', { name })));

beforeEach(() => {
  sessionStorage.clear();
  clearSessionDrafts();
  setWorkoutAccountIdentity('coach@test');
  vi.mocked(api.put).mockReset().mockResolvedValue({ data: {} });
});

const comment = (linkId = 'l1', workoutId = 'w1', saved: string | null = null) => (
  <CommentBox linkId={linkId} assignmentId="a1" workoutId={workoutId} saved={saved} />
);
const text = () => screen.getByLabelText<HTMLTextAreaElement>(/Comentario para/);

it('a comment on a session half written waits for its own session, until it is saved', async () => {
  const first = show(comment());
  fireEvent.change(text(), { target: { value: 'Buen ritmo' } });
  first.unmount();
  const other = show(comment('l1', 'w2'));
  expect(text()).toHaveValue('');
  other.unmount();
  const another = show(comment('l2', 'w1'));
  expect(text()).toHaveValue('');
  another.unmount();
  const back = show(comment());
  expect(text()).toHaveValue('Buen ritmo');
  await click('Guardar comentario');
  await waitFor(() => expect(api.put).toHaveBeenCalled());
  back.unmount();
  show(comment('l1', 'w1', 'Otro texto'));
  expect(text()).toHaveValue('Otro texto');
});

const athlete = (linkId: string, time = '09:00') =>
  ({
    linkId,
    setup: { reviewed: true },
    followup: { schedule: { day: 1, time, timeZone: 'Europe/Madrid', paused: false } },
  }) as unknown as CoachClient;
const hour = () => screen.getByLabelText('Hora del seguimiento');

it('a schedule half changed waits for its own athlete, until it is saved', async () => {
  const first = show(<ClientSchedule link={athlete('l1')} />);
  chooseOption(hour(), '18:00');
  first.unmount();
  const other = show(<ClientSchedule link={athlete('l2')} />);
  expect(hour()).toHaveTextContent('09:00');
  other.unmount();
  const back = show(<ClientSchedule link={athlete('l1')} />);
  expect(hour()).toHaveTextContent('18:00');
  await click('Guardar agenda');
  await waitFor(() => expect(vi.mocked(api.put).mock.calls[0][1]).toMatchObject({ time: '18:00' }));
  back.unmount();
  show(<ClientSchedule link={athlete('l1', '20:00')} />);
  expect(hour()).toHaveTextContent('20:00');
});
