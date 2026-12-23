import { beforeEach, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';

vi.mock('../api/client', () => ({ default: { get: vi.fn() } }));

import api from '../api/client';
import { keepWalk, useWalk } from '../lib/coach/rosterWalk';
import { setWorkoutAccountIdentity } from '../lib/workout/accountIdentity';

const at = (address: string) => {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[address]}>{children}</MemoryRouter>
    </QueryClientProvider>
  );
  return renderHook(() => useWalk().map((link) => link.linkId), { wrapper });
};
const LIST = '/ficha?lista=filtro%3Dcheckin';

beforeEach(() => {
  sessionStorage.clear();
  setWorkoutAccountIdentity('coach@test');
  vi.mocked(api.get).mockResolvedValue({ data: ['a', 'b', 'c'].map((linkId) => ({ linkId })) });
});

it('follows the list the athlete was opened from, in its order and only with current athletes', async () => {
  keepWalk('filtro=checkin', ['c', 'gone', 'a']);
  const { result } = at(LIST);
  await waitFor(() => expect(result.current).toEqual(['c', 'a']));
});

it('has nothing to follow from another list, another account or a direct link', async () => {
  keepWalk('filtro=checkin', ['c', 'a']);
  expect(at('/ficha').result.current).toEqual([]);
  expect(at('/ficha?lista=filtro%3Dpaused').result.current).toEqual([]);
  setWorkoutAccountIdentity('other@test');
  expect(at(LIST).result.current).toEqual([]);
  expect(api.get).not.toHaveBeenCalled();
});
