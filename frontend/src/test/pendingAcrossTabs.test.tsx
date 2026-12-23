import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { useSendPendingWrites } from '../hooks/use-pending-writes';
import { setWorkoutAccountIdentity } from '../lib/workout/accountIdentity';

const KEY = 'ascension_pending_writes:leo%40test';
afterEach(() => setWorkoutAccountIdentity(null));

it('reads again what another tab has sent, and only then', async () => {
  setWorkoutAccountIdentity('leo@test');
  const client = new QueryClient();
  const reread = vi.spyOn(client, 'invalidateQueries');
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  renderHook(() => useSendPendingWrites('token'), { wrapper });
  const change = (key: string, oldValue: string | null, newValue: string | null) =>
    window.dispatchEvent(new StorageEvent('storage', { key, oldValue, newValue }));
  change(KEY, null, '[{}]');
  change('ascension_pending_writes:mia%40test', '[{}]', null);
  await Promise.resolve();
  expect(reread).not.toHaveBeenCalled();
  change(KEY, '[{}]', null);
  await waitFor(() => expect(reread).toHaveBeenCalledWith({ queryKey: ['nutritionData'] }));
  expect(reread).toHaveBeenCalledWith({ queryKey: ['weights'] });
});
