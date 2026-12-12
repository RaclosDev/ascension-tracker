import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { passkeySignIn } from './passkeySignIn';
import {
  deviceHasPasskey,
  markDeviceHasPasskey,
  shouldOpenPasskeyAutomatically,
} from '../utils/passkeyDevice';
import { passkeyPromptAnswered } from '../utils/passkeyPrompt';

const { signInWithPasskey } = vi.hoisted(() => ({ signInWithPasskey: vi.fn() }));
vi.mock('./accountAccess', () => ({ signInWithPasskey }));

const payload = btoa(JSON.stringify({ email: 'ana@example.com' })).replace(/=+$/, '');
const token = `h.${payload}.s`;
const cancel = () => new DOMException('x', 'NotAllowedError');

describe('passkeySignIn', () => {
  const login = vi.fn();
  beforeEach(() => {
    vi.clearAllMocks();
    login.mockResolvedValue(undefined);
  });
  afterEach(() => localStorage.clear());

  it('opens the session and remembers the passkey on this device', async () => {
    signInWithPasskey.mockResolvedValue(token);
    const ceremony = { requestId: 'r', options: { publicKey: {} } };

    expect(await passkeySignIn(login, { ceremony })).toBe(true);
    expect(signInWithPasskey).toHaveBeenCalledWith({ ceremony });
    expect(login).toHaveBeenCalledWith(token);
    expect(deviceHasPasskey()).toBe(true);
    expect(passkeyPromptAnswered('ana@example.com')).toBe(true);
  });

  it('takes a closed dialog as a cancel, counting it when it opened on its own', async () => {
    markDeviceHasPasskey();
    signInWithPasskey.mockRejectedValue(cancel());
    expect(await passkeySignIn(login)).toBe(false);
    expect(shouldOpenPasskeyAutomatically()).toBe(true);

    expect(await passkeySignIn(login, { automatic: true })).toBe(false);
    expect(await passkeySignIn(login, { automatic: true })).toBe(false);
    expect(shouldOpenPasskeyAutomatically()).toBe(false);
    expect(login).not.toHaveBeenCalled();
  });

  it('throws real failures, except when it opened on its own', async () => {
    const failure = new Error('Llave no reconocida');
    signInWithPasskey.mockRejectedValue(failure);
    await expect(passkeySignIn(login)).rejects.toBe(failure);
    expect(await passkeySignIn(login, { automatic: true })).toBe(false);
  });
});
