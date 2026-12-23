import { act, cleanup, render, screen } from '@testing-library/react';
import toast from 'react-hot-toast';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const waiting = vi.hoisted(() => ({ list: [{}] }));
vi.mock('../lib/pendingWrites', () => ({ pendingNow: () => waiting.list }));

import AppToaster from '../components/AppToaster';
import { PENDING_NOTICE, undoNotice } from '../lib/undoNotice';

const OFFLINE = 'Sin conexión: se enviará cuando vuelva.';
const undo = () => screen.queryByRole('button', { name: 'Deshacer' });

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  waiting.list = [{}];
  render(
    <MemoryRouter>
      <AppToaster />
    </MemoryRouter>,
  );
});
afterEach(() => {
  act(() => toast.remove());
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('on a phone, being offline is said after «Deshacer», not over it', () => {
  act(() => void undoNotice('Alimento eliminado', async () => {}));
  act(() => void toast(OFFLINE, { id: PENDING_NOTICE }));
  expect(undo()).toBeInTheDocument();
  expect(screen.queryByText(OFFLINE)).toBeNull();
  act(() => vi.advanceTimersByTime(5100));
  expect(screen.getByText(OFFLINE)).toBeInTheDocument();
});

it('is not said if nothing waits any more, and what was already said is not repeated', () => {
  act(() => void toast(OFFLINE, { id: PENDING_NOTICE }));
  act(() => vi.advanceTimersByTime(10));
  act(() => void undoNotice('Alimento quitado', async () => {}));
  act(() => vi.advanceTimersByTime(7000));
  expect(screen.queryByText(OFFLINE)).toBeNull();

  act(() => void undoNotice('Alimento quitado', async () => {}));
  act(() => void toast(OFFLINE, { id: PENDING_NOTICE }));
  waiting.list = [];
  act(() => vi.advanceTimersByTime(7000));
  expect(screen.queryByText(OFFLINE)).toBeNull();
});

it('any other notice still takes its place', () => {
  act(() => void undoNotice('Alimento eliminado', async () => {}));
  act(() => void toast.error('No se ha podido guardar'));
  act(() => vi.advanceTimersByTime(2000));
  expect(undo()).toBeNull();
  expect(screen.getByText('No se ha podido guardar')).toBeInTheDocument();
});
