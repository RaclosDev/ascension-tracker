import { expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { GoogleAuth } from '../components/GoogleAuth';

const script = () =>
  document.querySelector<HTMLScriptElement>('script[src^="https://accounts.google.com/"]');

it('says that Google did not load and asks for its script again', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ googleClientId: 'id-de-prueba' })),
  );
  render(<GoogleAuth>Botón de Google</GoogleAuth>);
  expect(await screen.findByText('Botón de Google')).toBeInTheDocument();

  act(() => script()!.onerror!(new Event('error')));
  expect(screen.getByRole('alert')).toHaveTextContent('No se ha podido cargar');
  expect(screen.queryByText('Botón de Google')).not.toBeInTheDocument();
  expect(script()).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect(screen.getByText('Botón de Google')).toBeInTheDocument();
  expect(script()).not.toBeNull();
  vi.unstubAllGlobals();
});
