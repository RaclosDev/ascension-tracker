import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import LandingNav from './LandingNav';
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

describe('«Iniciar sesión» on the landing', () => {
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
    fireEvent.click(screen.getByRole('link', { name: 'Iniciar sesión' }));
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

    fireEvent.click(screen.getByRole('link', { name: 'Iniciar sesión' }));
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

    fireEvent.click(screen.getByRole('link', { name: 'Iniciar sesión' }));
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
    fireEvent.click(screen.getByRole('link', { name: 'Iniciar sesión' }));
    expect(mocks.passkeySignIn).not.toHaveBeenCalled();
    expect(seen?.pathname).toBe('/login');
  });

  it('links the athletes and the coaches landings', () => {
    render(
      <MemoryRouter>
        <LandingNav audience="athlete" />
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
    expect(screen.getByRole('link', { name: 'Crear cuenta gratis' })).toHaveAttribute(
      'href',
      '/registro',
    );
  });

  it('offers the trial to coaches', () => {
    render(
      <MemoryRouter>
        <LandingNav audience="coach" />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'Probar 14 días gratis' })).toHaveAttribute(
      'href',
      '/registro',
    );
  });

  it('leaves the coaches out when asked', () => {
    render(
      <MemoryRouter>
        <LandingNav showCoaches={false} />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('link', { name: 'Entrenadores' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Iniciar sesión' })).toBeInTheDocument();
  });
});
