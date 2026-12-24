import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import api from '../api/client';
import ClientPowerlifting from '../components/coach/ClientPowerlifting';
import type { PowerMark, SavedPowerProfile } from '../lib/coach/powerlifting';
import { clearSessionDrafts } from '../lib/sessionDrafts';

vi.mock('../api/client', () => ({
  default: { get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() },
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { email: 'coach@test' } }) }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const mocked = vi.mocked(api);
const old: PowerMark = {
  id: 'm1',
  lift: 'SQUAT',
  kg: 180,
  date: '2026-11-09',
  context: 'TRAINING',
  reference: '',
};
let server: SavedPowerProfile;

beforeEach(async () => {
  vi.clearAllMocks();
  sessionStorage.clear();
  clearSessionDrafts();
  server = {
    linkId: 'l1',
    version: 1,
    updatedAt: null,
    profile: {
      enabled: true,
      equipment: 'CLASSIC',
      federation: '',
      trainingMax: { squat: null, bench: null, deadlift: null },
      marks: [old],
      notes: '',
      exerciseMappings: [],
    },
  };
  mocked.get.mockImplementation(async (url) => ({
    data: url.endsWith('/powerlifting') ? server : [],
  }));
  mocked.put.mockImplementation(async (_url, request) => {
    server = {
      ...server,
      profile: (request as SavedPowerProfile).profile,
      version: server.version + 1,
    };
    return { data: server };
  });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={['/?vista=marcas']}>
        <ClientPowerlifting linkId="l1" canEdit />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await screen.findByRole('button', { name: 'Añadir sentadilla' });
});
afterEach(cleanup);

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const form = (name = 'Nueva marca de sentadilla') => screen.getByRole('group', { name });
const weight = (name?: string) => within(form(name)).getByRole('textbox', { name: /^Peso/ });
const write = (kg: string, name?: string) =>
  fireEvent.change(weight(name), { target: { value: kg } });
const savedKilos = () => server.profile.marks.map((m) => m.kg);

it('saves the mark still being written with the rest', async () => {
  click('Añadir press de banca');
  write('100', 'Nueva marca de press de banca');
  click('Añadir');
  click('Añadir sentadilla');
  write('190');
  click('Guardar');
  await waitFor(() => expect(savedKilos()).toEqual([180, 100, 190]));
  expect(await screen.findByText('Sin cambios pendientes.')).toBeInTheDocument();
  expect(screen.queryByRole('group', { name: 'Nueva marca de sentadilla' })).toBeNull();
});

it('counts as a change on its own; opening the form does not', async () => {
  click('Añadir sentadilla');
  expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled();
  write('190');
  expect(screen.getByText('Tienes cambios sin guardar.')).toBeInTheDocument();
  click('Guardar');
  await waitFor(() => expect(savedKilos()).toEqual([180, 190]));
});

it('says in the field what is wrong and keeps it', async () => {
  click('Añadir sentadilla');
  write('2000');
  click('Guardar');
  expect(await screen.findByText('Indica un peso entre 0,01 y 1500 kg.')).toBeInTheDocument();
  expect(weight()).toHaveValue('2000');
  expect(weight()).toHaveFocus();
  expect(mocked.put).not.toHaveBeenCalled();
});

it('stays when leaving for another tab, and is told from there', async () => {
  click('Añadir sentadilla');
  fireEvent.change(screen.getByLabelText('Referencia'), { target: { value: 'Test de fuerza' } });
  fireEvent.click(screen.getByRole('link', { name: 'Resumen' }));
  expect(screen.getByText('Tienes cambios sin guardar.')).toBeInTheDocument();
  click('Guardar');
  expect(await screen.findByText('Indica un peso entre 0,01 y 1500 kg.')).toBeInTheDocument();
  expect(screen.getByLabelText('Referencia')).toHaveValue('Test de fuerza');
  // Competitions is another screen: this one goes away whole.
  write('185');
  fireEvent.click(screen.getByRole('link', { name: 'Competiciones' }));
  await screen.findByText('Calendario de competiciones');
  fireEvent.click(screen.getByRole('link', { name: 'Marcas' }));
  expect(weight()).toHaveValue('185');
  click('Descartar cambios');
  expect(screen.getByText('Sin cambios pendientes.')).toBeInTheDocument();
  expect(screen.queryByRole('group', { name: 'Nueva marca de sentadilla' })).toBeNull();
});

it('is not lost to another mark, nor when correcting one', async () => {
  click('Añadir sentadilla');
  write('190');
  click('Añadir press de banca');
  write('100', 'Nueva marca de press de banca');
  fireEvent.click(screen.getByRole('button', { name: /^Sentadilla, 180 kg/ }));
  write('182,5', 'Editar marca de sentadilla');
  click('Guardar');
  await waitFor(() => expect(savedKilos()).toEqual([182.5, 190, 100]));
});
