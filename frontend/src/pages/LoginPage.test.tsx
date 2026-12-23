import type React from 'react';
import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CredentialResponse } from '@react-oauth/google';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import LoginPage from './LoginPage';
import { authBackground, RECOVER_STATE } from '../components/landing/authOverlay';
import { PASSKEY_TRIED_STATE } from '../utils/passkeyDevice';

const { post, login, autoSignIn } = vi.hoisted(() => ({
  post: vi.fn(),
  login: vi.fn(),
  autoSignIn: vi.fn(),
}));
vi.mock('../api/client', () => ({ default: { post } }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ login }) }));
vi.mock('../hooks/usePasskeySignIn', () => ({
  usePasskeyAutoSignIn: autoSignIn,
  useConditionalPasskey: () => () => {},
  usePasskeyButton: () => ({ busy: false, signIn: vi.fn() }),
}));
vi.mock('@react-oauth/google', () => ({
  GoogleOAuthProvider: ({ children }: { children: React.ReactNode }) => children,
  useGoogleOAuth: () => ({ clientId: 'test-client', scriptLoadedSuccessfully: false }),
  GoogleLogin: ({ onSuccess }: { onSuccess: (response: CredentialResponse) => void }) => (
    <button onClick={() => onSuccess({ credential: 'google-id-credential' })}>Elegir cuenta</button>
  ),
}));
// The Google client id comes from the build here (no /api/auth/config request).
vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'test-client');

beforeAll(() => {
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
});

function renderLogin(path = '/login', state?: unknown) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: path, state }]}>
      <LoginPage />
    </MemoryRouter>,
  );
}

describe('Google authentication contract', () => {
  beforeEach(() => vi.clearAllMocks());

  it('exchanges the Google identity credential for an application session', async () => {
    post.mockResolvedValue({ data: { token: 'application-session' } });
    renderLogin();
    fireEvent.click(screen.getByRole('button', { name: 'Elegir cuenta' }));
    await waitFor(() => expect(login).toHaveBeenCalledWith('application-session'));
    expect(post).toHaveBeenCalledWith('/auth/login', { token: 'google-id-credential' });
  });

  it('opens on the recovery step for who comes to ask for another link', () => {
    renderLogin('/login', { [RECOVER_STATE]: true });
    expect(screen.getByRole('heading', { name: 'Recupera tu contraseña' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar enlace' })).toBeInTheDocument();
    expect(autoSignIn).toHaveBeenLastCalledWith(false);
  });

  it('does not establish a session when the backend omits its token', async () => {
    post.mockResolvedValue({ data: {} });
    renderLogin();
    fireEvent.click(screen.getByRole('button', { name: 'Elegir cuenta' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido iniciar sesión');
    expect(login).not.toHaveBeenCalled();
  });
});

describe('one door for signing in and signing up', () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([
    ['/login', 'Entra en Ascension', 'Si es tu primera vez, se crea tu cuenta.'],
    ['/registro', 'Crea tu cuenta', 'Si ya tienes una, entras con ella.'],
  ])('%s opens the same card under its own title', (path, title, note) => {
    renderLogin(path);
    expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    expect(screen.getByText(note)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Crea una gratis' })).not.toBeInTheDocument();
    expect(
      screen.getAllByRole('link', { name: 'Probar la demo sin registrarte' }),
    ).not.toHaveLength(0);
  });

  it('names the card after what it asks for when the password was forgotten', () => {
    renderLogin();
    fireEvent.click(screen.getByRole('button', { name: '¿Has olvidado tu contraseña?' }));
    expect(screen.getByRole('heading', { name: 'Recupera tu contraseña' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Volver' }));
    expect(screen.getByRole('heading', { name: 'Entra en Ascension' })).toBeInTheDocument();
  });

  it('says the coach invited them when they come from the link', () => {
    localStorage.setItem(
      'ascension:pending-invitation',
      JSON.stringify({ token: 'a'.repeat(43), expiresAt: Date.now() + 60_000 }),
    );
    renderLogin();
    localStorage.clear();
    expect(screen.getByText('Tu entrenador te ha invitado.')).toBeInTheDocument();
  });

  it('links the terms of use and the privacy page', () => {
    renderLogin();
    expect(screen.getByRole('link', { name: 'condiciones de uso' })).toHaveAttribute(
      'href',
      '/terminos',
    );
    expect(screen.getByRole('link', { name: 'privacidad' })).toHaveAttribute('href', '/privacidad');
  });

  it('opens the passkey on its own, unless it was already asked for on «Iniciar sesión»', () => {
    const { unmount } = renderLogin();
    expect(autoSignIn).toHaveBeenLastCalledWith(true);
    unmount();
    renderLogin('/login', { [PASSKEY_TRIED_STATE]: true });
    expect(autoSignIn).toHaveBeenLastCalledWith(false);
  });
});

function Shell() {
  const location = useLocation();
  const background = authBackground(location);
  return (
    <>
      <Routes location={background ?? location}>
        <Route path="/" element={<p>portada</p>} />
        <Route path="/login" element={<LoginPage />} />
      </Routes>
      {background && <LoginPage overlay />}
      <p data-testid="path">{location.pathname}</p>
    </>
  );
}

describe('access on top of the landing', () => {
  beforeEach(() => vi.clearAllMocks());

  it('keeps the landing mounted under the window and closes back to it', async () => {
    const landing = { pathname: '/', search: '', hash: '', state: null, key: 'home' };
    render(
      <MemoryRouter
        initialEntries={[landing, { pathname: '/login', state: { background: landing } }]}
      >
        <Shell />
      </MemoryRouter>,
    );
    expect(screen.getByText('portada')).toBeInTheDocument();
    const dialog = screen.getByRole('dialog', { name: 'Entra en Ascension' });
    expect(dialog).toHaveAttribute('open');
    expect(screen.getByTestId('path')).toHaveTextContent('/login');

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent(/^\/$/));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows the page on its own when /login is opened directly', () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <Shell />
      </MemoryRouter>,
    );
    expect(screen.queryByText('portada')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Entra en Ascension' })).toBeInTheDocument();
  });
});
