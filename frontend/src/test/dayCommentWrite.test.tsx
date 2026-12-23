import { expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('../api/client', () => ({ default: { get: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock('../components/coach/SavedReplies', () => ({ SavedReplies: () => null }));

import api from '../api/client';
import { DayNote } from '../components/coach/DayComments';

it('shows the comment from the tap and opens it again, as written, if it is refused', async () => {
  let refuse!: (error: unknown) => void;
  vi.mocked(api.put).mockImplementation(() => new Promise((_, reject) => (refuse = reject)));
  const client = new QueryClient();
  const day = () => (
    <QueryClientProvider client={client}>
      <DayNote
        linkId="l1"
        date="2026-12-22"
        note={{ date: '2026-12-22', text: 'Antes', updatedAt: '' }}
      />
    </QueryClientProvider>
  );
  const view = render(day());
  fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Después' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  // Never the old one in between.
  expect(screen.queryByText('Antes')).toBeNull();
  expect(await screen.findByText('Enviando…')).toBeInTheDocument();
  expect(screen.getByText('Después')).toBeInTheDocument();
  // Even if by then the coach is on another screen.
  view.unmount();
  await act(async () => refuse(new Error('no')));
  render(day());
  expect(screen.getByRole('textbox')).toHaveValue('Después');
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
  expect(screen.getByText('Antes')).toBeInTheDocument();
  client.clear();
});

it('la respuesta del atleta se ve aunque el comentario esté a medio corregir', () => {
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <DayNote
        linkId="l1"
        date="2026-12-21"
        note={{ date: '2026-12-21', text: 'Bien', updatedAt: '', reply: 'Me costó' }}
      />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
  expect(screen.getByRole('textbox')).toHaveValue('Bien');
  expect(screen.getByText('Me costó')).toBeInTheDocument();
  client.clear();
});
