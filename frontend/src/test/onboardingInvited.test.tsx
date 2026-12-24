import { beforeEach, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('../api/client', () => ({
  default: { get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() },
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ logout: vi.fn() }) }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

import api from '../api/client';
import OnboardingScreen from '../components/OnboardingScreen';
import { rememberPendingInvitation, type InvitationProfile } from '../lib/coach/api';
import { clearSessionDrafts } from '../lib/sessionDrafts';
import { setWorkoutAccountIdentity } from '../lib/workout/accountIdentity';
import { chooseOption } from './selectMenu';

const press = (name: string | RegExp) =>
  act(async () => fireEvent.click(screen.getByRole('button', { name })));
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const WHOLE: InvitationProfile = {
  sex: 'F',
  age: 34,
  heightCm: 168,
  startWeight: 72.5,
  goalWeight: 64.5,
  activityFactor: 1.375,
  appModules: 'TRAINING',
};

const openInvited = (profile: InvitationProfile) => {
  rememberPendingInvitation('t'.repeat(43));
  vi.mocked(api.get).mockResolvedValue({ data: null });
  vi.mocked(api.post).mockImplementation(async (url) => ({
    data:
      url === '/coaching/invitations/preview'
        ? { coach: { name: 'Álex Ortega', email: 'alex@test', picture: null }, profile }
        : {},
  }));
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <OnboardingScreen onComplete={vi.fn()} />
    </QueryClientProvider>,
  );
};

beforeEach(() => {
  vi.clearAllMocks();
  clearSessionDrafts();
  sessionStorage.clear();
  localStorage.clear();
  window.history.replaceState(null, '');
  setWorkoutAccountIdentity('invitada@test');
  vi.mocked(api.put).mockResolvedValue({ data: {} });
});

it('starts at once when the coach filled in everything', async () => {
  openInvited(WHOLE);
  expect(await screen.findByText(/ya ha rellenado tus datos/)).toBeInTheDocument();
  expect(screen.getByText('72,5 kg')).toBeInTheDocument();
  await press('Empezar');
  expect(api.put).toHaveBeenCalledWith(
    '/settings',
    expect.objectContaining({ sex: 'F', heightCm: 168 }),
  );
});

it('asks for what the coach left out, without guessing the sex', async () => {
  openInvited({ ...WHOLE, sex: null, age: null });
  await waitFor(() => expect(screen.getByRole('radio', { name: /Solo entreno/ })).toBeChecked());
  expect(screen.queryByText(/ya ha rellenado tus datos/)).not.toBeInTheDocument();
  await press('Continuar');
  expect(screen.getByLabelText('Altura (cm)')).toHaveValue('168');
  type('Edad', '34');
  await press('Empezar');
  expect(screen.getByText('Elige una opción')).toBeInTheDocument();
  expect(api.put).not.toHaveBeenCalled();

  chooseOption(screen.getByLabelText('Sexo'), 'F');
  await press('Empezar');
  expect(api.put).toHaveBeenCalledWith(
    '/settings',
    expect.objectContaining({ sex: 'F', age: 34, heightCm: 168, startWeight: 72.5 }),
  );
});
