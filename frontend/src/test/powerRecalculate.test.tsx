import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import ClientPowerlifting from '../components/coach/ClientPowerlifting';
import { confirmAction } from '../lib/confirmation';
import api from '../api/client';

vi.mock('../api/client', () => ({ default: { get: vi.fn(), put: vi.fn(), post: vi.fn() } }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { email: 'coach@test' } }) }));
vi.mock('../lib/confirmation', () => ({ confirmAction: vi.fn().mockResolvedValue(false) }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
afterEach(cleanup);

it('asks to recalculate without giving kilos the athlete may not have', async () => {
  let profile = {
    linkId: 'l1',
    version: 1,
    updatedAt: null,
    profile: {
      enabled: true,
      equipment: 'CLASSIC',
      federation: '',
      trainingMax: { squat: 130, bench: null, deadlift: null },
      marks: [],
      notes: '',
      exerciseMappings: [],
    },
  };
  vi.mocked(api.get).mockImplementation(async (url) => ({
    data: url.endsWith('/powerlifting')
      ? profile
      : url.endsWith('/block/outdated-loads')
        ? { weeks: ['2027-02-01'], programs: [] }
        : [],
  }));
  vi.mocked(api.put).mockImplementation(async (_url, request) => {
    profile = { ...profile, ...(request as object), version: 2 };
    return { data: profile };
  });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>
        <ClientPowerlifting linkId="l1" canEdit />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  fireEvent.change(await screen.findByDisplayValue('130'), { target: { value: '140' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  await waitFor(() => expect(confirmAction).toHaveBeenCalled());
  const { description } = vi.mocked(confirmAction).mock.calls[0][0];
  expect(description).toContain('Sentadilla: TM 130 → 140 kg (+10 kg).');
  expect(description).not.toContain('pasa de');
});
