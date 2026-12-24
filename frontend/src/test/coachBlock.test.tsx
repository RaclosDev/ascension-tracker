import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { onlineManager, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { BlockView } from '../components/coach/BlockView';
import api from '../api/client';
import { createAppQueryClient } from '../lib/queryClient';

vi.mock('../api/client', () => ({ default: { get: vi.fn() } }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { email: 'coach@test' } }) }));
vi.mock('../lib/workout/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/workout/api')>()),
  useCustomExercises: () => ({ data: [] }),
}));
vi.mock('../lib/workout/catalog-query', () => ({ useExerciseCatalog: () => ({ data: [] }) }));
const mocked = vi.mocked(api);
const link = {
  linkId: 'l1',
  client: { name: 'Atleta', email: 'athlete@test', picture: null },
  since: '2026-10-01',
  permissions: {
    training: true,
    nutrition: false,
    body: false,
    editTraining: true,
    editNutrition: false,
  },
};
const meet = (name: string, date: string) => ({ id: name, content: { name, date } });
const client = createAppQueryClient();
const show = () =>
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <BlockView link={link} lead={null} week="2026-12-21" onOpenWeek={() => undefined} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-24T12:00:00Z'));
  mocked.get.mockImplementation(async (url) => ({
    data: url.endsWith('/block')
      ? { block: null, weeks: [] }
      : url.endsWith('/meets')
        ? [meet('Copa', '2026-12-23'), meet('Regional', '2027-02-20')]
        : [],
  }));
});
afterEach(() => {
  cleanup();
  client.clear();
  vi.useRealTimers();
});

describe('Bloque de un atleta', () => {
  it('counts the weeks to the next meet, not to one already held this week', async () => {
    show();
    expect(await screen.findByText('Compite en 8 semanas')).toBeInTheDocument();
  });

  it('says there is no network instead of loading for ever, or showing other weeks under these dates', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    onlineManager.setOnline(false);
    show();
    expect(await screen.findByText(/^Sin conexión/)).toBeInTheDocument();
    cleanup();
    onlineManager.setOnline(true);
    show();
    await screen.findByText('Compite en 8 semanas');
    onlineManager.setOnline(false);
    fireEvent.click(screen.getByRole('button', { name: 'Empezar una semana después' }));
    expect(await screen.findByText(/^Sin conexión/)).toBeInTheDocument();
    onlineManager.setOnline(true);
    online.mockRestore();
  });

  it('asks again on every visit, but not twice in a row', async () => {
    const asked = () => mocked.get.mock.calls.filter(([url]) => url.endsWith('/block')).length;
    show();
    await screen.findByText('Compite en 8 semanas');
    const first = asked();
    cleanup();
    show();
    await screen.findByText('Compite en 8 semanas');
    expect(asked()).toBe(first);
    cleanup();
    vi.setSystemTime(new Date('2026-12-24T12:00:10Z'));
    show();
    await waitFor(() => expect(asked()).toBeGreaterThan(first));
  });
});
