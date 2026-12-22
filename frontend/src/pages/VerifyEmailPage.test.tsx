import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import VerifyEmailPage from './VerifyEmailPage';

const mocks = vi.hoisted(() => ({ verifyEmail: vi.fn(), login: vi.fn() }));
vi.mock('../auth/accountAccess', () => ({ verifyEmail: mocks.verifyEmail }));

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ login: mocks.login }) }));

const enter = (password: string) => {
  fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: 'Verificar y entrar' }));
};
const renderAt = (hash: string) => {
  window.history.replaceState(null, '', `/verificar-email${hash}`);
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <VerifyEmailPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return invalidate;
};

describe('VerifyEmailPage', () => {
  afterEach(() => vi.clearAllMocks());

  it('explains a link without a token and sends nothing', () => {
    renderAt('');
    expect(screen.getByRole('alert')).toHaveTextContent('no es válido');
    expect(mocks.verifyEmail).not.toHaveBeenCalled();
  });

  it('verifies nothing until the password of the account is given', () => {
    renderAt('#token=abc');
    expect(screen.getByText(/Si no has creado tú esta cuenta, no hagas nada/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Verificar y entrar' })).toBeDisabled();
    expect(mocks.verifyEmail).not.toHaveBeenCalled();
  });

  it('verifies with the password, drops the token from the address bar and signs in', async () => {
    mocks.verifyEmail.mockResolvedValue('session');
    const invalidate = renderAt('#token=abc');
    enter('mi-clave');

    await waitFor(() => expect(mocks.login).toHaveBeenCalledWith('session'));
    expect(mocks.verifyEmail).toHaveBeenCalledTimes(1);
    expect(mocks.verifyEmail).toHaveBeenCalledWith('abc', 'mi-clave');
    expect(window.location.hash).toBe('');
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ['account', 'email'] }),
    );
  });

  it('shows why a spent link or a wrong password does not work', async () => {
    mocks.verifyEmail.mockRejectedValue({
      response: { data: { error: 'El enlace ha caducado.' } },
    });
    renderAt('#token=abc');
    enter('otra');

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('El enlace ha caducado.'),
    );
    expect(mocks.login).not.toHaveBeenCalled();
  });
});
