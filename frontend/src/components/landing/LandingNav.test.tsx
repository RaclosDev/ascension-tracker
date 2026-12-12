import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import LandingNav, { AudienceSwitch } from './LandingNav';
import { markDeviceHasPasskey, PASSKEY_TRIED_STATE } from '../../utils/passkeyDevice';

const mocks = vi.hoisted(() => ({
  login: vi.fn(),
  prepare: vi.fn(),
  stop: vi.fn(),
  take: vi.fn(),
  passkeySignIn: vi.fn(),
}));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ login: mocks.login }) }));
vi.mock('../../utils/passkeyOnTap', () => ({
  preparePasskeyTap: mocks.prepare,
  takePasskeyTap: mocks.take,
  passkeySignIn: mocks.passkeySignIn,
}));

let seen: { pathname: string; state: unknown } | null = null;
function Where() {
  const location = useLocation();
  seen = { pathname: location.pathname, state: location.state };
  return null;
}

const renderNav = () =>
  render(
    <MemoryRouter initialEntries={['/']}>
      <LandingNav />
      <Routes>
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );

const ceremony = { requestId: 'r', options: { publicKey: {} } };

describe('«Entrar» on the landing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    seen = null;
    mocks.prepare.mockReturnValue(mocks.stop);
    vi.stubGlobal('PublicKeyCredential', function PublicKeyCredential() {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('opens the access on top of the landing on a device without passkey', () => {
    renderNav();
    fireEvent.click(screen.getByRole('link', { name: 'Entrar' }));
    expect(mocks.prepare).not.toHaveBeenCalled();
    expect(seen?.pathname).toBe('/login');
    expect(seen?.state).toMatchObject({ background: { pathname: '/' } });
  });

  it('asks for the passkey on the same tap with the challenge ready', async () => {
    markDeviceHasPasskey();
    mocks.take.mockReturnValue(ceremony);
    mocks.passkeySignIn.mockResolvedValue(true);
    const { unmount } = renderNav();
    await waitFor(() => expect(mocks.prepare).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('link', { name: 'Entrar' }));
    expect(mocks.passkeySignIn).toHaveBeenCalledWith(mocks.login, {
      automatic: true,
      ceremony,
    });
    await waitFor(() => expect(mocks.passkeySignIn).toHaveBeenCalled());
    expect(seen?.pathname).toBe('/');
    unmount();
    expect(mocks.stop).toHaveBeenCalled();
  });

  it('opens the usual access without asking again when the passkey is closed', async () => {
    markDeviceHasPasskey();
    mocks.take.mockReturnValue(ceremony);
    mocks.passkeySignIn.mockResolvedValue(false);
    renderNav();
    await waitFor(() => expect(mocks.prepare).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('link', { name: 'Entrar' }));
    await waitFor(() => expect(seen?.pathname).toBe('/login'));
    expect(seen?.state).toMatchObject({
      [PASSKEY_TRIED_STATE]: true,
      background: { pathname: '/' },
    });
  });

  it('just opens the access when no challenge is ready yet', async () => {
    markDeviceHasPasskey();
    mocks.take.mockReturnValue(undefined);
    renderNav();
    await waitFor(() => expect(mocks.prepare).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('link', { name: 'Entrar' }));
    expect(mocks.passkeySignIn).not.toHaveBeenCalled();
    expect(seen?.pathname).toBe('/login');
  });

  it('links the athletes and the coaches landings', () => {
    render(
      <MemoryRouter>
        <AudienceSwitch audience="athlete" />
      </MemoryRouter>,
    );
    const who = screen.getByRole('navigation', { name: 'Para quién' });
    expect(within(who).getByRole('link', { name: 'Atletas' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(who).getByRole('link', { name: 'Entrenadores' })).toHaveAttribute(
      'href',
      '/entrenadores',
    );
  });

  it('has a single way in, for signing in and signing up alike', () => {
    render(
      <MemoryRouter>
        <LandingNav audience="coach" />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'Entrar' })).toHaveAttribute('href', '/login');
    expect(screen.queryByRole('link', { name: /Iniciar sesión|Crear cuenta|Probar/ })).toBeNull();
  });

  it('lists the sections of each landing in order, then the demo', () => {
    const { unmount } = render(
      <MemoryRouter>
        <LandingNav audience="athlete" />
      </MemoryRouter>,
    );
    const names = () =>
      within(screen.getByRole('navigation', { name: 'Secciones' }))
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')]);
    expect(names()).toEqual([
      ['Cómo funciona', '#como-funciona'],
      ['Pruébalo', '#pruebalo'],
      ['Progreso', '#progreso'],
      ['Demo', '/demo'],
    ]);
    unmount();
    render(
      <MemoryRouter>
        <LandingNav audience="coach" />
      </MemoryRouter>,
    );
    expect(names()).toEqual([
      ['Cómo funciona', '#como-funciona'],
      ['Revisión', '#revision'],
      ['Precios', '#precios'],
      ['Demo', '/demo/entrenador'],
    ]);
  });
});
