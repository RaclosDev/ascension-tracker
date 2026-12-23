import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import api from '../api/client';
import { SettingsCoachSection } from '../components/settings/SettingsCoachSection';

vi.mock('../api/client', () => ({ default: { get: vi.fn() } }));

it('waits for the permissions of today before letting them be changed', async () => {
  const link = {
    linkId: 'l1',
    coach: { name: 'Laura', email: 'l@example.com' },
    permissions: {
      training: true,
      nutrition: true,
      body: true,
      editTraining: false,
      editNutrition: false,
    },
    since: '2026-11-01T10:00:00Z',
  };
  let answer: (value: unknown) => void = () => {};
  vi.mocked(api.get).mockImplementation((url: string) =>
    url === '/coaching/coaches'
      ? new Promise((next) => (answer = next))
      : Promise.resolve({ data: [] }),
  );
  const client = new QueryClient();
  // Kept from the last visit: nutrition was taken away since, on another phone.
  client.setQueryData(['coaching', 'coaches'], [link], { updatedAt: 1 });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <SettingsCoachSection />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  expect(screen.getByText('Cargando…')).toBeInTheDocument();
  expect(screen.queryByRole('checkbox')).toBeNull();
  answer({ data: [{ ...link, permissions: { ...link.permissions, nutrition: false } }] });
  expect(await screen.findByRole('checkbox', { name: /Nutrición/ })).not.toBeChecked();
});
