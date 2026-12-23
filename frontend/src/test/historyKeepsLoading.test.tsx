import { act, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import api from '../api/client';
import HistoryView from '../components/workout/history';

vi.mock('../api/client', () => ({ default: { get: vi.fn() } }));
vi.mock('@/components/workout/history-item', () => ({
  HistoryItem: ({ w }: { w: { id: string } }) => <li data-testid="session">{w.id}</li>,
}));

let near: (() => void) | null = null;
class Observer {
  constructor(private call: (entries: { isIntersecting: boolean }[]) => void) {}
  observe() {
    near = () => this.call([{ isIntersecting: true }]);
  }
  disconnect() {
    near = null;
  }
}
afterEach(() => vi.unstubAllGlobals());

const session = (id: string) => ({ id, startedAt: 1, finishedAt: 2, exercises: [] });

function open(pages: Record<number, () => unknown>) {
  const asked: number[] = [];
  vi.mocked(api.get).mockImplementation(async (url: string) => {
    const page = /^\/workouts\?page=(\d+)/.exec(url)?.[1];
    if (page === undefined) return { data: [] };
    asked.push(Number(page));
    return { data: pages[Number(page)]() };
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <HistoryView />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return asked;
}

it('brings the next sessions as the end comes near, without repeating one', async () => {
  vi.stubGlobal('IntersectionObserver', Observer);
  const asked = open({
    0: () => ({ content: [session('a'), session('b')], number: 0, totalPages: 2 }),
    1: () => ({ content: [session('b'), session('c')], number: 1, totalPages: 2 }),
  });
  await screen.findByText('a');
  await waitFor(() => expect(near).not.toBeNull());
  act(() => near!());
  await screen.findByText('c');
  expect(screen.getAllByTestId('session').map((e) => e.textContent)).toEqual(['a', 'b', 'c']);
  expect(asked).toEqual([0, 1]);
  expect(near).toBeNull();
});

it('stops at a failure and leaves the button to try again', async () => {
  vi.stubGlobal('IntersectionObserver', Observer);
  const asked = open({
    0: () => ({ content: [session('a')], number: 0, totalPages: 2 }),
    1: () => {
      throw new Error('sin red');
    },
  });
  await screen.findByText('a');
  await waitFor(() => expect(near).not.toBeNull());
  act(() => near!());
  await screen.findByRole('button', { name: /Reintentar/ });
  expect(near).toBeNull();
  expect(asked).toEqual([0, 1]);
});
