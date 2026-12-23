import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { refreshAccessToken } from '../api/client';
import {
  clearSessionSignal,
  hasSessionSignal,
  isPublicEntry,
  isUnknownEntry,
} from '../auth/sessionSignal';
import { clearSessionLogoutPending } from '../auth/sessionBoundary';

vi.mock('idb-keyval', () => ({ get: vi.fn(), set: vi.fn(), del: vi.fn() }));
vi.mock('../lib/workout/notifications', () => ({ releasePushDeviceOnLogout: vi.fn() }));
vi.mock('@/api/client', () => ({
  default: { defaults: { headers: { common: {} } }, get: vi.fn(), post: vi.fn() },
  memoryToken: null,
  setMemoryToken: vi.fn(),
  invalidateAuthSession: vi.fn(),
  logoutSession: vi.fn().mockResolvedValue(undefined),
  refreshAccessToken: vi.fn().mockResolvedValue(null),
  authBroadcast: null,
}));

const SIGNAL = 'ascension_session';
const setSignal = () => (document.cookie = `${SIGNAL}=1; Path=/`);

function renderAuth() {
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <AuthProvider>{children}</AuthProvider>
    </QueryClientProvider>
  );
  return renderHook(() => useAuth(), { wrapper });
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  clearSessionSignal();
  clearSessionLogoutPending();
});

afterEach(() => window.history.replaceState(null, '', '/'));

describe('señal de sesión', () => {
  it('distingue las páginas públicas de las de la app', () => {
    for (const path of ['/', '/entrenadores', '/login', '/registro', '/privacidad', '/login/'])
      expect(isPublicEntry(path)).toBe(true);
    for (const path of ['/dashboard', '/nutrition', '/entrenador/atletas/l1', '/invitacion/x'])
      expect(isPublicEntry(path)).toBe(false);
  });

  it('distingue lo que no existe de las pantallas de la app y de la web', () => {
    for (const path of ['/no-existe', '/dashbord', '/no/existe'])
      expect(isUnknownEntry(path)).toBe(true);
    for (const path of [
      '/',
      '/index.html',
      '/entrenadores/',
      '/dashboard',
      '/entrenador/atletas/l1',
      '/checkin/x',
    ])
      expect(isUnknownEntry(path)).toBe(false);
  });

  it('se lee de la cookie y del perfil guardado, y se borra al cerrar sesión', () => {
    expect(hasSessionSignal()).toBe(false);
    setSignal();
    expect(hasSessionSignal()).toBe(true);
    clearSessionSignal();
    expect(hasSessionSignal()).toBe(false);
    localStorage.setItem('ascension_cached_user', JSON.stringify({ email: 'a@b.c', name: 'A' }));
    expect(hasSessionSignal()).toBe(true);
  });
});

describe('arranque en una página pública', () => {
  it('sin señal no pide /auth/refresh y enseña la portada al momento', async () => {
    window.history.replaceState(null, '', '/');
    const { result } = renderAuth();
    await waitFor(() => expect(result.current.isReady).toBe(true));
    expect(refreshAccessToken).not.toHaveBeenCalled();
    expect(result.current.token).toBeNull();
  });

  it('con señal sí recupera la sesión (otra pestaña o una visita anterior)', async () => {
    setSignal();
    window.history.replaceState(null, '', '/');
    const { result } = renderAuth();
    await waitFor(() => expect(result.current.isReady).toBe(true));
    expect(refreshAccessToken).toHaveBeenCalledTimes(1);
  });

  it('dentro de la app la recupera siempre, aunque no haya señal', async () => {
    window.history.replaceState(null, '', '/dashboard');
    const { result } = renderAuth();
    await waitFor(() => expect(result.current.isReady).toBe(true));
    expect(refreshAccessToken).toHaveBeenCalledTimes(1);
  });
});
