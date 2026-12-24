import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, expect, it, vi } from 'vitest';
import { SettingsAccessCard } from './SettingsAccessCard';
import { ConfirmationDialog } from '../ui/ConfirmationDialog';

const mocks = vi.hoisted(() => ({
  getEmailStatus: vi.fn(),
  requestPasswordReset: vi.fn(),
  logoutEverywhere: vi.fn(),
  pending: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock('react-hot-toast', () => ({ default: mocks.toast }));
vi.mock('../../auth/accountAccess', () => ({
  getEmailStatus: mocks.getEmailStatus,
  requestPasswordReset: mocks.requestPasswordReset,
}));
vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: { email: 'ana@test' }, logoutEverywhere: mocks.logoutEverywhere }),
}));
vi.mock('../../lib/pendingWrites', () => ({ hasPendingWrites: mocks.pending }));
vi.mock('../../lib/workout/outbox', () => ({ hasPendingWorkouts: () => false }));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getEmailStatus.mockResolvedValue({ verified: true, notice: null, hasPassword: true });
});
const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SettingsAccessCard />
      <ConfirmationDialog />
    </QueryClientProvider>,
  );
const press = async (name: string) =>
  act(async () => fireEvent.click(await screen.findByRole('button', { name })));

it('sends the link to the email of the account once it is confirmed', async () => {
  show();
  await press('Cambiar contraseña');
  expect(screen.getByRole('dialog')).toHaveTextContent(/ana@test.*sesiones.*llaves de acceso/);
  expect(mocks.requestPasswordReset).not.toHaveBeenCalled();
  await press('Enviar enlace');
  expect(mocks.requestPasswordReset).toHaveBeenCalledWith('ana@test');
  expect(await screen.findByRole('button', { name: 'Enlace enviado' })).toBeDisabled();
});

it('an account that only signs in with Google has no password to change', async () => {
  mocks.getEmailStatus.mockResolvedValue({ verified: true, notice: null, hasPassword: false });
  show();
  await waitFor(() => expect(mocks.getEmailStatus).toHaveBeenCalled());
  expect(screen.getByRole('button', { name: 'Cerrar en todos los dispositivos' })).toBeEnabled();
  expect(screen.queryByRole('button', { name: 'Cambiar contraseña' })).toBeNull();
});

it('closes every session only when confirmed, and says it when it could not', async () => {
  mocks.pending.mockReturnValue(true);
  mocks.logoutEverywhere.mockRejectedValue(new Error('x'));
  show();
  await press('Cerrar en todos los dispositivos');
  expect(screen.getByRole('dialog')).toHaveTextContent(
    /todos los dispositivos, incluido este.*falta por enviar/,
  );
  expect(mocks.logoutEverywhere).not.toHaveBeenCalled();
  await press('Cerrar en todos');
  expect(mocks.logoutEverywhere).toHaveBeenCalledTimes(1);
  expect(mocks.toast.error).toHaveBeenCalledWith(
    'No se han podido cerrar las sesiones. Sigues dentro.',
  );
});
