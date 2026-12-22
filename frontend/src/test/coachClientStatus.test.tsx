import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

import api from '../api/client';
import CoachClientsPage from '../pages/CoachClientsPage';
import { signalText, type ClientStatus } from '../lib/coach/clientStatus';
import { emptySetup } from '../lib/coach/setup';

const mockedApi = vi.mocked(api);
const permissions = {
  training: true,
  nutrition: true,
  body: true,
  editTraining: false,
  editNutrition: false,
};
const client = (linkId: string, name: string) => ({
  linkId,
  client: { name, email: `${linkId}@test`, picture: null },
  permissions,
  setup: { ...emptySetup(), reviewed: true },
  since: '2026-09-01T10:00:00Z',
});
const status = (linkId: string, over: Partial<ClientStatus>): ClientStatus => ({
  linkId,
  level: 'GREEN',
  lastActivity: '2026-11-04',
  pendingReplies: 0,
  weightChange: null,
  signals: [],
  ...over,
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('Semáforo de atletas', () => {
  it('puts the clients who need attention first and says why', async () => {
    const responses: Record<string, unknown> = {
      '/coach/profile': { coach: true },
      '/coach/checkin-template': { questions: ['¿Qué tal la semana?'], custom: false },
      '/coach/clients': [client('a', 'Ana'), client('b', 'Bruno'), client('c', 'Carla')],
      '/coach/clients/status': [
        status('a', { weightChange: -0.7 }),
        status('b', {
          level: 'RED',
          signals: [{ reason: 'INACTIVE', level: 'RED', value: 9 }],
          pendingReplies: 2,
        }),
        status('c', {
          level: 'AMBER',
          signals: [{ reason: 'CHECKIN_MISSING', level: 'AMBER', value: 1 }],
        }),
      ],
    };
    mockedApi.get.mockImplementation(async (url: string) => ({ data: responses[url] ?? [] }));
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter>
          <CoachClientsPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await screen.findAllByText('Al día');
    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual([
      'Atleta',
      'Semana siguiente',
      'Último registro',
      'Peso · 3 sem.',
      'Último seguimiento',
      'Siguiente paso',
    ]);
    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1);
    expect(rows.map((tr) => within(tr).getAllByRole('link')[0].textContent)).toEqual([
      'Bruno',
      'Carla',
      'Ana',
    ]);
    expect(rows[0]).toHaveTextContent('Responder seguimiento');
    expect(rows[0]).toHaveTextContent('2');
    expect(rows[1]).toHaveTextContent('Ver seguimiento atrasado');
    expect(rows[2]).toHaveTextContent('Al día');
    for (const row of rows) expect(within(row).getAllByRole('link').length).toBeLessThanOrEqual(3);

    fireEvent.change(screen.getByRole('combobox', { name: 'Filtrar atletas' }), {
      target: { value: 'checkin' },
    });
    const filtered = within(screen.getByRole('table')).getAllByRole('row').slice(1);
    expect(filtered.map((tr) => within(tr).getAllByRole('link')[0].textContent)).toEqual(['Bruno']);
  });

  it('counts and filters the alerts by the same week review as Inicio', async () => {
    const row = (linkId: string, level: string) => ({
      linkId,
      level,
      signals: [{ reason: level === 'GREEN' ? 'WEIGHT_FLAT' : 'KCAL_OFF', level, value: -13 }],
    });
    const responses: Record<string, unknown> = {
      '/coach/profile': { coach: true },
      '/coach/clients': [client('a', 'Ana'), client('b', 'Bruno')],
      // Ana has no program: something for the coach to do, not an alert.
      '/coach/clients/status': [
        status('a', {
          level: 'AMBER',
          signals: [{ reason: 'NO_PROGRAM', level: 'AMBER', value: 0 }],
        }),
        status('b', {}),
      ],
      '/coach/clients/week': {
        start: '2026-11-02',
        days: 7,
        rows: [row('b', 'AMBER'), row('a', 'GREEN')],
      },
    };
    mockedApi.get.mockImplementation(async (url: string) => ({ data: responses[url] ?? [] }));
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter>
          <CoachClientsPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const tile = await screen.findByRole('button', { name: /Con alertas ?1/ });
    fireEvent.click(tile);
    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1);
    expect(rows.map((tr) => within(tr).getAllByRole('link')[0].textContent)).toEqual(['Bruno']);
  });

  it('describes every reason in plain words', () => {
    expect(signalText({ reason: 'CHECKIN_MISSING', level: 'RED', value: 2 })).toBe(
      '2 semanas sin seguimiento',
    );
    expect(signalText({ reason: 'FEW_FOOD_LOGS', level: 'AMBER', value: 3 })).toBe(
      'Comida registrada 3 de 7 días',
    );
    expect(signalText({ reason: 'WEIGHT_STALLED', level: 'AMBER', value: 3 })).toBe(
      'Pocos cambios de peso en las últimas 3 semanas',
    );
  });
});
