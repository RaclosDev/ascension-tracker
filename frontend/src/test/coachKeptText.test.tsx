import { beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

vi.mock('../api/client', () => ({ default: { get: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock('../components/coach/SavedReplies', () => ({ SavedReplies: () => null }));
vi.mock('@/lib/coach/professionalSettings', () => ({
  useProfessionalSettings: () => ({ data: { repeatWeeks: false } }),
}));

import api from '../api/client';
import type { CoachClient } from '../lib/coach/api';
import type { CoachSetup } from '../lib/coach/setup';
import { setWorkoutAccountIdentity } from '../lib/workout/accountIdentity';
import { ClientSetupForm } from '../components/coach/ClientSetup';
import { DayNote } from '../components/coach/DayComments';

let server: CoachSetup;
const show = (ui: ReactNode) =>
  render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

/** The athlete's settings, with its two halves reading the same athlete. */
function Settings() {
  const { data } = useQuery({
    queryKey: ['coach', 'clients'],
    queryFn: async () => ({ linkId: 'l1', setup: { ...server } }) as unknown as CoachClient,
  });
  return data ? (
    <>
      <ClientSetupForm link={data} part="objetivo" />
      <ClientSetupForm link={data} part="servicio" />
    </>
  ) : null;
}
const goal = () => screen.findByLabelText(/objetivo/i);

beforeEach(() => {
  sessionStorage.clear();
  setWorkoutAccountIdentity('coach@test');
  server = {
    services: { training: true, nutrition: false, progress: false },
    goal: 'Fuerza',
    experience: null,
    trainingDays: 4,
    equipment: null,
    reviewed: true,
  };
  vi.mocked(api.put).mockImplementation(async (_url, body) => {
    server = body as CoachSetup;
    return { data: server };
  });
});

it('saving the goal does not take back the service changed a moment before', async () => {
  show(<Settings />);
  await goal();
  fireEvent.click(screen.getByLabelText('Nutrición'));
  await waitFor(() => expect(server.services.nutrition).toBe(true));
  await waitFor(() => expect(screen.getByLabelText('Nutrición')).toBeChecked());
  fireEvent.change(await goal(), { target: { value: 'Hipertrofia' } });
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Guardar objetivo' })));
  await waitFor(() => expect(server.goal).toBe('Hipertrofia'));
  expect(server.services.nutrition).toBe(true);
});

it('a goal half written is still there after going to another section, until it is saved', async () => {
  show(<Settings />);
  fireEvent.change(await goal(), { target: { value: 'Hipertrofia' } });
  cleanup();
  show(<Settings />);
  expect(await goal()).toHaveValue('Hipertrofia');
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Guardar objetivo' })));
  await waitFor(() => expect(server.goal).toBe('Hipertrofia'));
  server.goal = 'Otra';
  cleanup();
  show(<Settings />);
  expect(await goal()).toHaveValue('Otra');
});

it('so is a comment, which goes once sent or cancelled', async () => {
  const note = () => show(<DayNote linkId="l1" date="2026-12-22" saved="Antes" />);
  note();
  fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'A medias' } });
  cleanup();
  note();
  expect(screen.getByRole('textbox')).toHaveValue('A medias');
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
  cleanup();
  note();
  expect(screen.queryByRole('textbox')).toBeNull();
});
