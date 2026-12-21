import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, MemoryRouter, Outlet, RouterProvider } from 'react-router-dom';
import { Suspense } from 'react';

vi.mock('../api/client', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock('../context/AuthContext', () => ({ getCachedUser: () => ({ email: 'ana@test.dev' }) }));

import api from '../api/client';
import { ConsentGate } from '../components/consent/ConsentGate';
import { savedConsents, type ConsentStatus } from '../lib/consents';
import { usePageScroll } from '../hooks/use-page-scroll';
import { lazyWithRetry, remembered } from '../utils/lazyWithRetry';
import { readSteps } from '../utils/trackingMutations';

const get = vi.mocked(api.get);
const answer = { granted: true, version: '3', at: '2026-01-01' };
const accepted: ConsentStatus = {
  version: '3',
  consents: { TERMS: answer, PRIVACY: answer, HEALTH_DATA: answer, AI_HEALTH: answer },
};

afterEach(cleanup);

describe('Permisos al arrancar', () => {
  beforeEach(() => localStorage.clear());
  const gate = () =>
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter initialEntries={['/dashboard']}>
          <ConsentGate>
            <p>La app</p>
          </ConsentGate>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  const save = (email: string, status: ConsentStatus) =>
    localStorage.setItem('ascension_consents', JSON.stringify({ email, status }));

  it('abre con lo ya aceptado aunque la red falle', async () => {
    save('ana@test.dev', accepted);
    get.mockRejectedValue(new Error('Network Error'));
    gate();
    expect(screen.getByText('La app')).toBeInTheDocument();
    await act(async () => {});
    expect(screen.getByText('La app')).toBeInTheDocument();
  });

  it('no usa lo que aceptó otra cuenta', () => {
    save('otra@test.dev', accepted);
    expect(savedConsents()).toBeNull();
  });

  it('pregunta en cuanto el servidor dice que los textos han cambiado', async () => {
    save('ana@test.dev', accepted);
    get.mockResolvedValue({ data: { ...accepted, version: '4' } });
    gate();
    expect(await screen.findByText('Hemos actualizado los textos legales')).toBeInTheDocument();
    expect(screen.queryByText('La app')).toBeNull();
  });
});

it('una pantalla nueva empieza arriba y volver atrás conserva la posición', async () => {
  function Shell() {
    usePageScroll();
    return (
      <main className="main-content" style={{ overflowY: 'auto' }}>
        <Outlet />
      </main>
    );
  }
  const router = createMemoryRouter(
    [
      {
        element: <Shell />,
        children: [
          { path: '/tracking', element: <p>Seguimiento</p> },
          { path: '/workout', element: <p>Entreno</p> },
        ],
      },
    ],
    { initialEntries: ['/tracking'] },
  );
  render(<RouterProvider router={router} />);
  const main = document.querySelector('main')!;
  main.scrollTop = 480;
  main.dispatchEvent(new Event('scroll'));
  await act(() => router.navigate('/workout'));
  expect(main.scrollTop).toBe(0);
  await act(() => router.navigate(-1));
  expect(main.scrollTop).toBe(480);
});

it('una pantalla ya descargada sale sin pasar por el esqueleto', async () => {
  const load = remembered(async () => ({ default: () => <p>Pantalla</p> }));
  await load();
  const Page = lazyWithRetry(load);
  render(
    <Suspense fallback={<p>Cargando</p>}>
      <Page />
    </Suspense>,
  );
  expect(screen.getByText('Pantalla')).toBeInTheDocument();
  expect(screen.queryByText('Cargando')).toBeNull();
});

it('los pasos con punto de miles no se guardan como ocho', () => {
  expect(readSteps('8.000')).toBe('8000');
  expect(readSteps('8000')).toBe('8000');
});
