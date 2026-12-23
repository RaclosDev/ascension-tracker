import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import EmailAccess from './EmailAccess';

const mocks = vi.hoisted(() => ({
  login: vi.fn(),
  startSignUp: vi.fn(),
  signInWithPassword: vi.fn(),
  requestPasswordReset: vi.fn(),
  passkeysSupported: vi.fn(),
  deviceHasPasskey: vi.fn(),
  buttonSignIn: vi.fn(),
  stopAutofill: vi.fn(),
}));

vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ login: mocks.login }) }));
vi.mock('../../auth/accountAccess', () => ({
  startSignUp: mocks.startSignUp,
  signInWithPassword: mocks.signInWithPassword,
  requestPasswordReset: mocks.requestPasswordReset,
}));
vi.mock('../../hooks/usePasskeySignIn', () => ({
  useConditionalPasskey: () => mocks.stopAutofill,
  usePasskeyButton: () => ({ busy: false, signIn: mocks.buttonSignIn }),
}));
vi.mock('../../utils/passkeyDevice', () => ({ deviceHasPasskey: mocks.deviceHasPasskey }));
vi.mock('../../utils/webauthn', () => ({
  passkeysSupported: mocks.passkeysSupported,
  passkeyButtonLabel: () => 'Entrar con Face ID o Touch ID',
}));

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const httpError = (status: number, error: string) => ({
  isAxiosError: true,
  response: { status, data: { error } },
});

const continueWith = (email: string, password: string) => {
  type('Email', email);
  type('Contraseña', password);
  fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
};

describe('EmailAccess: one door to sign in or sign up', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.passkeysSupported.mockReturnValue(true);
    mocks.deviceHasPasskey.mockReturnValue(false);
    mocks.buttonSignIn.mockResolvedValue(true);
  });

  it('signs in when the email and password belong to an account', async () => {
    mocks.signInWithPassword.mockResolvedValue('session');
    render(<EmailAccess />);
    continueWith(' ana@example.com ', 'una-frase-larga');

    await waitFor(() => expect(mocks.login).toHaveBeenCalledWith('session'));
    expect(mocks.signInWithPassword).toHaveBeenCalledWith('ana@example.com', 'una-frase-larga');
    expect(mocks.startSignUp).not.toHaveBeenCalled();
    // The passkey offered in the autofill is cancelled before sending the form.
    expect(mocks.stopAutofill).toHaveBeenCalled();
  });

  it('starts the sign-up when the server does not recognise them, and opens no session', async () => {
    mocks.signInWithPassword.mockRejectedValue(httpError(401, 'Email o contraseña incorrectos.'));
    mocks.startSignUp.mockResolvedValue('Te hemos enviado un correo.');
    render(<EmailAccess />);
    continueWith('ana@example.com', 'una-frase-larga');

    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('Revisa tu correo');
    expect(status).toHaveTextContent('ana@example.com');
    // It covers both cases without saying which one it was.
    expect(status).toHaveTextContent('Si ya tenías cuenta');
    expect(mocks.startSignUp).toHaveBeenCalledWith('ana@example.com', 'una-frase-larga');
    expect(mocks.login).not.toHaveBeenCalled();
    // The password is not kept once it has been sent.
    fireEvent.click(screen.getByRole('button', { name: 'Volver' }));
    expect((screen.getByLabelText('Contraseña') as HTMLInputElement).value).toBe('');
  });

  it('says there is no connection instead of asking to try again', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    mocks.signInWithPassword.mockRejectedValue({ isAxiosError: true, code: 'ERR_NETWORK' });
    render(<EmailAccess />);
    continueWith('ana@example.com', 'una-frase-larga');
    expect(await screen.findByRole('alert')).toHaveTextContent('Sin conexión');
    online.mockRestore();
  });

  it('does not try to sign up with a password too short for a new account', async () => {
    mocks.signInWithPassword.mockRejectedValue(httpError(401, 'Email o contraseña incorrectos.'));
    render(<EmailAccess />);
    continueWith('ana@example.com', 'corta');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Email o contraseña incorrectos. Para crear una cuenta nueva, la contraseña necesita al menos 8 caracteres.',
    );
    expect(mocks.startSignUp).not.toHaveBeenCalled();
  });

  it('says both things when the sign-up rejects the password', async () => {
    mocks.signInWithPassword.mockRejectedValue(httpError(401, 'Email o contraseña incorrectos.'));
    mocks.startSignUp.mockRejectedValue(httpError(400, 'Esa contraseña es de las más usadas.'));
    render(<EmailAccess />);
    continueWith('ana@example.com', 'password123');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Email o contraseña incorrectos.');
    expect(alert).toHaveTextContent('Esa contraseña es de las más usadas.');
  });

  it('reports the sign-in failure when the sign-up is unavailable', async () => {
    mocks.signInWithPassword.mockRejectedValue(httpError(401, 'Email o contraseña incorrectos.'));
    mocks.startSignUp.mockRejectedValue(httpError(503, 'No disponible.'));
    render(<EmailAccess />);
    continueWith('ana@example.com', 'una-frase-larga');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /^Email o contraseña incorrectos\. Ahora mismo no se pueden crear cuentas nuevas\.$/,
    );
  });

  it('shows other errors as they are, without signing up', async () => {
    mocks.signInWithPassword.mockRejectedValue(httpError(429, 'Demasiados intentos.'));
    render(<EmailAccess />);
    continueWith('ana@example.com', 'una-frase-larga');

    expect(await screen.findByRole('alert')).toHaveTextContent('Demasiados intentos.');
    expect(mocks.startSignUp).not.toHaveBeenCalled();
  });

  it('checks the shape of the email before asking the server', () => {
    render(<EmailAccess />);
    continueWith('ana', 'una-frase-larga');
    expect(screen.getByRole('alert')).toHaveTextContent('Escribe un email válido');
    expect(mocks.signInWithPassword).not.toHaveBeenCalled();
  });

  it('sends the reset link and goes back', async () => {
    mocks.requestPasswordReset.mockResolvedValue(undefined);
    render(<EmailAccess />);
    fireEvent.click(screen.getByRole('button', { name: '¿Has olvidado tu contraseña?' }));
    type('Email', 'ana@example.com');
    fireEvent.click(screen.getByRole('button', { name: 'Enviar enlace' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Si hay una cuenta');
    expect(mocks.requestPasswordReset).toHaveBeenCalledWith('ana@example.com');
    fireEvent.click(screen.getByRole('button', { name: 'Volver' }));
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeInTheDocument();
  });

  it('asks for the passkey on the tap, with the label of what the device asks for', async () => {
    render(<EmailAccess />);
    fireEvent.click(screen.getByRole('button', { name: 'Entrar con Face ID o Touch ID' }));
    await waitFor(() => expect(mocks.buttonSignIn).toHaveBeenCalled());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows why the passkey failed', async () => {
    mocks.buttonSignIn.mockRejectedValue(httpError(401, 'Llave no reconocida.'));
    render(<EmailAccess />);
    fireEvent.click(screen.getByRole('button', { name: 'Entrar con Face ID o Touch ID' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Llave no reconocida.');
  });

  it('puts the passkey first when this device already signed in with one', () => {
    mocks.deviceHasPasskey.mockReturnValue(true);
    render(<EmailAccess alternatives={<button type="button">Continuar con Google</button>} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons[0]).toHaveAccessibleName('Entrar con Face ID o Touch ID');
    // Same look as in its usual place: only the order changes.
    expect(buttons[0]).toHaveClass('fam-access__btn');
    expect(buttons[0]).not.toHaveClass('fam-access__btn--primary');
  });

  it('shows the password on demand and gives no fixed length hint', () => {
    render(<EmailAccess />);
    const field = screen.getByLabelText('Contraseña');
    expect(field).toHaveAttribute('type', 'password');
    expect(screen.queryByText(/mínimo/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Mostrar contraseña' }));
    expect(field).toHaveAttribute('type', 'text');
    const toggle = screen.getByRole('button', { name: 'Ocultar contraseña' });
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(toggle).toHaveTextContent('Ocultar');
  });

  it('leaves the passkey after the form otherwise, and hides it where unsupported', () => {
    const { unmount } = render(
      <EmailAccess alternatives={<button type="button">Continuar con Google</button>} />,
    );
    const buttons = screen.getAllByRole('button');
    expect(buttons[0]).toHaveAccessibleName('Continuar con Google');
    expect(buttons.at(-1)).toHaveAccessibleName('Entrar con Face ID o Touch ID');
    unmount();

    mocks.passkeysSupported.mockReturnValue(false);
    render(<EmailAccess />);
    expect(
      screen.queryByRole('button', { name: 'Entrar con Face ID o Touch ID' }),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('autocomplete', 'username');
  });
});
