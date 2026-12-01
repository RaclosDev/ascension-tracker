import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('../../lib/workout/notifications', () => ({
  enablePushNotifications: vi.fn(),
  disablePushNotifications: vi.fn(),
  pushNotificationsPaused: vi.fn(() => false),
  resumePushNotifications: vi.fn(),
}));
vi.mock('../../lib/android/nativePush', () => ({
  NATIVE_PUSH_CHANGED: 'ascension:avisos-nativos',
  nativePushActive: vi.fn(() => true),
  nativeState: vi.fn(),
  startNativePush: vi.fn(),
}));

import { enablePushNotifications, resumePushNotifications } from '../../lib/workout/notifications';
import { nativeState, startNativePush } from '../../lib/android/nativePush';
import { PushToggle } from '../../components/coach/PushToggle';

beforeEach(() => {
  vi.stubGlobal('navigator', { serviceWorker: {} });
  vi.stubGlobal('Notification', { permission: 'default' });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('Avisos en la app de Android', () => {
  it('opens the native permission screen instead of asking Chrome', () => {
    vi.mocked(nativeState).mockReturnValue('preguntar');
    render(<PushToggle text="Activa los avisos." />);
    fireEvent.click(screen.getByRole('button', { name: 'Activar avisos' }));
    expect(resumePushNotifications).toHaveBeenCalled();
    expect(startNativePush).toHaveBeenCalled();
    expect(enablePushNotifications).not.toHaveBeenCalled();
    expect(screen.getByText(/en este móvil/)).toBeInTheDocument();
  });

  it('sends to the phone settings when notifications are off there', () => {
    vi.mocked(nativeState).mockReturnValue('no');
    render(<PushToggle text="x" />);
    expect(screen.getByText(/desactivados en los ajustes del móvil/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Abrir ajustes/ }));
    expect(startNativePush).toHaveBeenCalled();
  });

  it('updates when the app reports a change after coming back', async () => {
    vi.mocked(nativeState).mockReturnValue('no');
    vi.mocked(enablePushNotifications).mockResolvedValue(true);
    render(<PushToggle text="x" />);
    vi.mocked(nativeState).mockReturnValue('si');
    act(() => {
      window.dispatchEvent(new Event('ascension:avisos-nativos'));
    });
    expect(await screen.findByText('Avisos activados en este dispositivo.')).toBeInTheDocument();
    expect(enablePushNotifications).toHaveBeenCalledOnce();
  });
});
