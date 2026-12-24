import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../api/client';
import { settingsQuery, weightDashboardQuery } from '../lib/queries';
import UtilitiesPage from '../pages/UtilitiesPage';

vi.mock('../api/client', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock('../components/utilities/AiNutritionChef', () => ({ default: () => null }));
vi.mock('../components/calculators/CalculatorCard', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
const mockedApi = vi.mocked(api);

/** The menu has already read the person's own figures; whether they coach is still on its way. */
function open(coach: boolean | 'unknown') {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: coach === 'unknown' ? 1 : false, retryDelay: 60_000, staleTime: Infinity },
    },
  });
  client.setQueryData(weightDashboardQuery.queryKey, { currentWeight: 80 } as never);
  client.setQueryData(settingsQuery.queryKey, { heightCm: 178, age: 40 } as never);
  mockedApi.get.mockImplementation((url: string) =>
    url === '/coach/profile' && coach === 'unknown'
      ? Promise.reject(new Error('timeout'))
      : Promise.resolve({ data: url === '/coach/profile' ? { coach } : [] }),
  );
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <UtilitiesPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe('UtilitiesPage', () => {
  it('starts from the figures of an athlete', async () => {
    open(false);
    expect(await screen.findByText('80 kg · 178 cm')).toBeDefined();
  });

  it('does not wait for a role that fails to arrive', async () => {
    open('unknown');
    expect(await screen.findByText('80 kg · 178 cm')).toBeDefined();
  });

  it('never fills in a coach’s own figures, not even while their role loads', async () => {
    open(true);
    expect(screen.queryByText(/80 kg/)).toBeNull();
    await waitFor(() => expect(screen.queryByText('Recetas con tus macros')).toBeNull());
    await waitFor(() => expect(mockedApi.get).toHaveBeenCalledWith('/coach/profile'));
    await new Promise((done) => setTimeout(done, 20));
    expect(screen.queryByText(/80 kg/)).toBeNull();
    expect((screen.getByLabelText('Peso corporal (kg)') as HTMLInputElement).value).toBe('');
    expect(document.body.innerHTML).not.toContain('value="178"');
  });

  it('lets a coach work out an athlete’s maintenance calories', async () => {
    open(true);
    const type = (id: string, value: string) =>
      fireEvent.change(document.getElementById(id)!, { target: { value } });
    await waitFor(() => expect(document.getElementById('calc-tdee-age')).not.toBeNull());
    type('calc-tdee-age', '30');
    type('calc-tdee-height', '180');
    type('calc-tdee-weight', '80');
    // Mifflin-St Jeor: 1.780 kcal at rest.
    expect(await screen.findByText(/En reposo gasta 1\.?780 kcal/)).toBeDefined();
    expect(screen.getByText(/2\.?136/)).toBeDefined();
  });

  it('says so when the figures of a run cannot be right', async () => {
    open(false);
    await screen.findByText('80 kg · 178 cm');
    const type = (label: string, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    type('Distancia (km)', '5');
    type('Tiempo (min)', '25');
    expect(screen.queryByText('Esos datos no cuadran. Revísalos.')).toBeNull();
    type('Tiempo (seg)', '75');
    expect(screen.getByText('Esos datos no cuadran. Revísalos.')).toBeDefined();
  });
});
