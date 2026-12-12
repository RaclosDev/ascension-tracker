import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  deviceHasPasskey,
  markDeviceHasPasskey,
  notePasskeyAutoCancel,
  quickPasskeyWanted,
  shouldOpenPasskeyAutomatically,
} from './passkeyDevice';

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('passkey on this device', () => {
  it('opens on its own only after the device signed in with one', () => {
    expect(deviceHasPasskey()).toBe(false);
    expect(shouldOpenPasskeyAutomatically()).toBe(false);
    markDeviceHasPasskey();
    expect(deviceHasPasskey()).toBe(true);
    expect(shouldOpenPasskeyAutomatically()).toBe(true);
  });

  it('stops opening on its own after two cancellations in a row, but keeps the button first', () => {
    markDeviceHasPasskey();
    notePasskeyAutoCancel();
    expect(shouldOpenPasskeyAutomatically()).toBe(true);
    notePasskeyAutoCancel();
    expect(shouldOpenPasskeyAutomatically()).toBe(false);
    expect(deviceHasPasskey()).toBe(true);
    // Signing in with it again starts over.
    markDeviceHasPasskey();
    expect(shouldOpenPasskeyAutomatically()).toBe(true);
  });

  it('counts no cancellations on a device without passkey', () => {
    notePasskeyAutoCancel();
    expect(deviceHasPasskey()).toBe(false);
  });

  it('wants the quick passkey only where the browser supports them', () => {
    markDeviceHasPasskey();
    vi.stubGlobal('PublicKeyCredential', undefined);
    expect(quickPasskeyWanted()).toBe(false);
    vi.stubGlobal('PublicKeyCredential', function PublicKeyCredential() {});
    expect(quickPasskeyWanted()).toBe(true);
  });
});
