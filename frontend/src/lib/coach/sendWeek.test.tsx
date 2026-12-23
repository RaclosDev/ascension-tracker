import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import type { ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import api from '../../api/client';
import { useSendWeek } from './sendWeek';
import type { SavedWeek } from './weeks';

vi.mock('../../api/client', () => ({ default: { get: vi.fn(), put: vi.fn() } }));

/** A server with versions whose answers can be lost, before or after saving. */
function server(link: string) {
  let now = { version: 1, content: { decision: 'primera' } };
  const state = { fails: '' as '' | 'before' | 'after' };
  vi.mocked(api.get).mockImplementation(async () => ({ data: { ...now } }));
  vi.mocked(api.put).mockImplementation(async (_url, body) => {
    const { content, expectedVersion } = body as { content: never; expectedVersion: number };
    if (state.fails === 'before') throw new AxiosError('sin red', 'ERR_NETWORK');
    if (expectedVersion !== now.version) throw new Error('409');
    now = { version: now.version + 1, content };
    if (state.fails === 'after') throw new AxiosError('sin red', 'ERR_NETWORK');
    return { data: { ...now } };
  });
  const client = new QueryClient();
  const hook = renderHook(() => useSendWeek(link, '2026-12-28'), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  const send = async (decision: string) => {
    let saved: SavedWeek | undefined;
    let error: unknown;
    await act(async () => {
      saved = await hook.result.current
        .send({ version: 1, content: { decision } } as unknown as SavedWeek)
        .catch((cause: unknown) => {
          error = cause;
          return undefined;
        });
    });
    if (error) throw error;
    return saved!;
  };
  return {
    state,
    send,
    hook,
    now: () => now,
    elsewhere: (decision: string) => (now = { version: now.version + 1, content: { decision } }),
  };
}

it('saves on top of what arrived though its answer was lost, even after a second failure', async () => {
  const s = server('a');
  s.state.fails = 'after';
  await expect(s.send('A')).rejects.toThrow('sin red');
  expect(s.hook.result.current.isOurs(s.now().content as never)).toBe(true);
  s.state.fails = 'before';
  await expect(s.send('B')).rejects.toThrow('sin red');
  s.state.fails = '';
  expect((await s.send('C')).version).toBe(3);
  expect(s.now().content.decision).toBe('C');
  expect(s.hook.result.current.isOurs({ decision: 'A' } as never)).toBe(false);
});

it('takes as saved the same week that had already arrived', async () => {
  const s = server('b');
  s.state.fails = 'after';
  await expect(s.send('A')).rejects.toThrow('sin red');
  s.state.fails = '';
  vi.mocked(api.put).mockClear();
  expect((await s.send('A')).version).toBe(2);
  expect(api.put).not.toHaveBeenCalled();
});

it('still refuses to go over what somebody else changed', async () => {
  const s = server('c');
  s.state.fails = 'before';
  await expect(s.send('A')).rejects.toThrow('sin red');
  s.elsewhere('ajena');
  s.state.fails = '';
  await expect(s.send('A')).rejects.toThrow('409');
  expect(s.now().content.decision).toBe('ajena');
});
