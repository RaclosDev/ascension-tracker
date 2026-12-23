import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

vi.mock('../api/client', () => ({ default: { get: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock('../components/coach/SavedReplies', () => ({ SavedReplies: () => null }));

import api from '../api/client';
import { CommentReply } from '../components/coach/CommentReply';
import { DayNote } from '../components/coach/DayComments';
import { useWorkoutComments } from '../lib/coach/comments';
import { setWorkoutAccountIdentity } from '../lib/workout/accountIdentity';

const show = (ui: ReactNode, client = new QueryClient()) =>
  render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
const comment = {
  id: 'c1',
  coach: { name: 'Eva', email: 'eva@test', picture: null },
  text: '¿Qué tal?',
  updatedAt: '2026-12-22T10:00:00Z',
  reply: null as string | null,
  canReply: true,
};
function Mine() {
  const { data } = useWorkoutComments('w1');
  return data?.map((c) => <CommentReply key={c.id} id={c.id!} reply={c.reply} open={c.canReply} />);
}
const write = (text: string) =>
  fireEvent.change(screen.getByLabelText('Tu respuesta'), { target: { value: text } });

beforeEach(() => {
  sessionStorage.clear();
  setWorkoutAccountIdentity('a@test');
  vi.mocked(api.get).mockResolvedValue({ data: [comment] });
  vi.mocked(api.put).mockResolvedValue({ data: null });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it('answers at the tap and stays once sent', async () => {
  show(<Mine />);
  fireEvent.click(await screen.findByRole('button', { name: 'Responder' }));
  write(' Mejor ');
  fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
  expect(screen.queryByRole('textbox')).toBeNull();
  await waitFor(() =>
    expect(api.put).toHaveBeenCalledWith('/coaching/comments/c1/reply', { text: 'Mejor' }),
  );
  expect(await screen.findByRole('button', { name: 'Editar' })).toBeInTheDocument();
  expect(screen.getByText('Mejor')).toBeInTheDocument();
});

it('goes back to the box, as written, if it is refused', async () => {
  vi.mocked(api.put).mockRejectedValue(new Error('no'));
  show(<Mine />);
  fireEvent.click(await screen.findByRole('button', { name: 'Responder' }));
  write('Mejor');
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Enviar' })));
  await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue('Mejor'));
});

it('with a coach who is no longer theirs it can be read and not written', async () => {
  show(<CommentReply id="c1" reply="Mejor" open={false} />);
  expect(screen.getByText('Mejor')).toBeInTheDocument();
  expect(screen.queryByRole('button')).toBeNull();
});

it('the coach reads it under the comment, and says so once', async () => {
  const note = {
    date: '2026-12-22',
    text: '¿Qué tal?',
    updatedAt: '',
    id: 'c1',
    reply: 'Mejor',
    repliedAt: '2026-12-22T11:00:00.123456Z',
  };
  const day = () => show(<DayNote linkId="l1" date="2026-12-22" note={note} />);
  day();
  expect(screen.getByText('Mejor')).toBeInTheDocument();
  cleanup();
  day();
  expect(api.put).toHaveBeenCalledTimes(1);
  expect(api.put).toHaveBeenCalledWith('/coach/comments/c1/reply-read', {
    repliedAt: note.repliedAt,
  });
});
