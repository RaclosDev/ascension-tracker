import '@testing-library/jest-dom/vitest';
import type React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { providerIds } = vi.hoisted(() => ({ providerIds: vi.fn() }));

vi.mock('@react-oauth/google', () => ({
  GoogleOAuthProvider: ({
    clientId,
    children,
  }: {
    clientId: string;
    children: React.ReactNode;
  }) => {
    providerIds(clientId);
    return children;
  },
}));

// Each test starts with the module's memory empty (no id asked for yet).
async function load() {
  vi.resetModules();
  return import('./GoogleAuth');
}

describe('GoogleAuth: the Google script only where its button is', () => {
  beforeEach(() => vi.stubEnv('VITE_GOOGLE_CLIENT_ID', ''));
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    providerIds.mockReset();
  });

  it('uses the id from the build without asking the server', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'build-id');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { GoogleAuth } = await load();
    render(<GoogleAuth>Botón</GoogleAuth>);
    expect(screen.getByText('Botón')).toBeInTheDocument();
    expect(providerIds).toHaveBeenCalledWith('build-id');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps the place while it asks the server, then mounts Google with that id', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ googleClientId: 'server-id' }), { status: 200 }),
      );
    vi.stubGlobal('fetch', fetchMock);
    const { GoogleAuth } = await load();
    render(<GoogleAuth placeholder={<span>Hueco</span>}>Botón</GoogleAuth>);
    expect(screen.getByText('Hueco')).toBeInTheDocument();
    expect(await screen.findByText('Botón')).toBeInTheDocument();
    expect(providerIds).toHaveBeenCalledWith('server-id');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/api\/auth\/config$/);
  });

  it('says so when the id cannot be loaded, and asks again on retry', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ googleClientId: 'server-id' }), { status: 200 }),
      );
    vi.stubGlobal('fetch', fetchMock);
    const { GoogleAuth } = await load();
    render(<GoogleAuth>Botón</GoogleAuth>);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se ha podido cargar el acceso con Google',
    );
    expect(providerIds).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Botón')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('treats an unconfigured server id as missing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ googleClientId: 'CHANGE_ME' }))),
    );
    const { loadGoogleClientId } = await load();
    await expect(loadGoogleClientId()).resolves.toBeNull();
  });
});
