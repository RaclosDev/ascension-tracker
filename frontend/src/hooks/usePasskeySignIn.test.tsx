import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePasskeyAutoSignIn, usePasskeyButton } from './usePasskeySignIn';
import { markDeviceHasPasskey } from '../utils/passkeyDevice';

const mocks = vi.hoisted(() => ({
  login: vi.fn(),
  startPasskeyLogin: vi.fn(),
  passkeySignIn: vi.fn(),
  needTap: vi.fn(),
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ login: mocks.login }) }));
vi.mock('../auth/accountAccess', () => ({ startPasskeyLogin: mocks.startPasskeyLogin }));
vi.mock('../auth/passkeySignIn', () => ({ passkeySignIn: mocks.passkeySignIn }));
vi.mock('../utils/webauthn', () => ({
  passkeysSupported: () => true,
  passkeysNeedTap: mocks.needTap,
  conditionalPasskeysAvailable: () => Promise.resolve(false),
}));

const ceremony = { requestId: 'r1', options: { publicKey: {} } };

function Button() {
  const passkey = usePasskeyButton(true);
  return (
    <button type="button" onClick={() => void passkey.signIn()}>
      {passkey.busy ? 'esperando' : 'llave'}
    </button>
  );
}

function Auto({ active }: { active: boolean }) {
  usePasskeyAutoSignIn(active);
  return null;
}

describe('passkey button', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.startPasskeyLogin.mockResolvedValue(ceremony);
  });

  it('uses the challenge asked for beforehand, so nothing is awaited before the dialog', async () => {
    mocks.passkeySignIn.mockResolvedValue(true);
    render(<Button />);
    await waitFor(() => expect(mocks.startPasskeyLogin).toHaveBeenCalledTimes(1));
    await act(async () => {});

    fireEvent.click(screen.getByRole('button'));
    expect(mocks.passkeySignIn).toHaveBeenCalledWith(
      mocks.login,
      expect.objectContaining({ ceremony }),
    );
    // And it asks for the next one straight away.
    await waitFor(() => expect(mocks.startPasskeyLogin).toHaveBeenCalledTimes(2));
  });

  it('cancels the request in flight when tapped again', async () => {
    let signal: AbortSignal | undefined;
    mocks.passkeySignIn.mockImplementation(
      (_login, args: { signal: AbortSignal }) =>
        new Promise((resolve) => {
          signal = args.signal;
          args.signal.addEventListener('abort', () => resolve(false));
        }),
    );
    render(<Button />);
    await act(async () => {});
    fireEvent.click(screen.getByRole('button'));
    expect(await screen.findByText('esperando')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button'));
    expect(signal?.aborted).toBe(true);
    expect(await screen.findByText('llave')).toBeInTheDocument();
    expect(mocks.passkeySignIn).toHaveBeenCalledTimes(1);
  });
});

describe('passkey that opens on its own', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.passkeySignIn.mockResolvedValue(false);
  });
  afterEach(() => localStorage.clear());

  it('opens once per showing on a device that signed in with one', () => {
    markDeviceHasPasskey();
    mocks.needTap.mockReturnValue(false);
    const { rerender } = render(<Auto active />);
    rerender(<Auto active />);
    expect(mocks.passkeySignIn).toHaveBeenCalledTimes(1);
    expect(mocks.passkeySignIn).toHaveBeenCalledWith(mocks.login, { automatic: true });

    rerender(<Auto active={false} />);
    rerender(<Auto active />);
    expect(mocks.passkeySignIn).toHaveBeenCalledTimes(2);
  });

  it('waits for a tap on Safari and the iPhone', () => {
    markDeviceHasPasskey();
    mocks.needTap.mockReturnValue(true);
    render(<Auto active />);
    expect(mocks.passkeySignIn).not.toHaveBeenCalled();
  });

  it('does nothing on a device without passkey', () => {
    mocks.needTap.mockReturnValue(false);
    render(<Auto active />);
    expect(mocks.passkeySignIn).not.toHaveBeenCalled();
  });
});
