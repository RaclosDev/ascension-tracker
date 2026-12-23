import { beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { Toaster } from 'react-hot-toast';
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
import { AthleteNote } from '../components/coach/AthleteNote';
import { AvoidedExercises } from '../components/coach/AvoidedExercises';
import { DayNote } from '../components/coach/DayComments';

let server: CoachSetup;
const show = (ui: ReactNode) =>
  render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

/** The athlete's settings, with its two halves reading the same athlete. */
function Settings() {
  const { data } = useQuery({
    queryKey: ['coach', 'clients', 'l1'],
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

it('two halves saved in a row over a slow connection both stay', async () => {
  const answers: (() => void)[] = [];
  vi.mocked(api.put).mockImplementation(
    (_url, body) =>
      new Promise((resolve) => {
        answers.push(() => {
          server = body as CoachSetup;
          resolve({ data: server });
        });
      }),
  );
  show(<Settings />);
  await goal();
  fireEvent.click(screen.getByLabelText('Nutrición'));
  fireEvent.change(await goal(), { target: { value: 'Hipertrofia' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar objetivo' }));
  // Typed while it is on its way: it is for the next save.
  fireEvent.change(await goal(), { target: { value: 'Hipertrofia y salud' } });
  await waitFor(() => expect(answers).toHaveLength(1));
  await act(async () => answers[0]());
  await waitFor(() => expect(answers).toHaveLength(2));
  await act(async () => answers[1]());
  await waitFor(() => expect(server.goal).toBe('Hipertrofia'));
  expect(server.services.nutrition).toBe(true);
  expect(await goal()).toHaveValue('Hipertrofia y salud');
});

it('a refused goal is kept even if the screen was left before the answer', async () => {
  let refuse = () => {};
  vi.mocked(api.put).mockImplementation(
    () => new Promise((_resolve, reject) => (refuse = () => reject(new Error('no')))),
  );
  show(<Settings />);
  fireEvent.change(await goal(), { target: { value: 'Hipertrofia' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar objetivo' }));
  await waitFor(() => expect(api.put).toHaveBeenCalled());
  cleanup();
  await act(async () => refuse());
  show(<Settings />);
  expect(await goal()).toHaveValue('Hipertrofia');
});

it('a note half written keeps what was pinned to it meanwhile', () => {
  const note = (pinnedNote: string) =>
    show(
      <AthleteNote
        link={
          { linkId: 'l1', notes: { pinnedNote, avoidedExercises: [] } } as unknown as CoachClient
        }
      />,
    );
  note('Hombro');
  fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Hombro derecho' } });
  cleanup();
  note('Hombro\nSeguimiento: durmió mal');
  expect(screen.getByRole('textbox')).toHaveValue('Hombro derecho\nSeguimiento: durmió mal');
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
  cleanup();
  // Opened and left as it was, it is not a draft of anything.
  note('Hombro');
  fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
  cleanup();
  note('Rodilla');
  expect(screen.queryByRole('textbox')).toBeNull();
});

it('undoing a removed exercise brings back only that one', async () => {
  const item = (exerciseId: string) => ({ exerciseId, name: exerciseId, reason: null });
  const sent: string[][] = [];
  vi.mocked(api.put).mockImplementation(async (_url, body) => {
    const { avoidedExercises } = body as { avoidedExercises: { exerciseId: string }[] };
    sent.push(avoidedExercises.map((e) => e.exerciseId));
    return { data: {} };
  });
  const cache = new QueryClient();
  const key = ['coach', 'clients', 'l1'];
  cache.setQueryData(key, {
    linkId: 'l1',
    notes: { pinnedNote: null, avoidedExercises: ['a', 'b', 'c'].map(item) },
  });
  function List() {
    const { data } = useQuery<CoachClient>({ queryKey: key, enabled: false });
    return <AvoidedExercises link={data!} />;
  }
  render(
    <QueryClientProvider client={cache}>
      <Toaster />
      <List />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Quitar a de los vetados' }));
  const undo = await screen.findByRole('button', { name: 'Deshacer' });
  fireEvent.click(screen.getByRole('button', { name: 'Quitar c de los vetados' }));
  await waitFor(() => expect(sent).toEqual([['b', 'c'], ['b']]));
  fireEvent.click(undo);
  await waitFor(() => expect(sent[2]).toEqual(['a', 'b']));
});

it('so is a comment, which goes once sent or cancelled', async () => {
  const note = () =>
    show(
      <DayNote
        linkId="l1"
        date="2026-12-22"
        note={{ date: '2026-12-22', text: 'Antes', updatedAt: '' }}
      />,
    );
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
