import { afterEach, expect, it, vi } from 'vitest';
import { AxiosError } from 'axios';
import { MutationObserver, onlineManager } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { createAppQueryClient } from '../lib/queryClient';

vi.mock('react-hot-toast', () => ({ default: { error: vi.fn() } }));
const network = () => new AxiosError('Network Error', AxiosError.ERR_NETWORK);
afterEach(() => {
  onlineManager.setOnline(true);
  vi.clearAllMocks();
});

it('without a network a write fails out loud instead of waiting where nobody sees it', async () => {
  onlineManager.setOnline(false);
  const mutationFn = vi.fn().mockRejectedValue(network());
  const save = new MutationObserver(createAppQueryClient(), { mutationFn });
  await expect(save.mutate(undefined)).rejects.toThrow('Network Error');
  expect(mutationFn).toHaveBeenCalledTimes(1);
  expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/^Sin conexión/), {
    id: 'offline-write',
  });
});

it('leaves its own notice to what is kept on the device', async () => {
  const save = new MutationObserver(createAppQueryClient(), {
    mutationFn: vi.fn().mockRejectedValue(network()),
    meta: { ownNotice: true },
  });
  await expect(save.mutate(undefined)).rejects.toThrow();
  expect(toast.error).not.toHaveBeenCalled();
});

it('does not ask again for what the server refused, and once more without a network', () => {
  const retry = createAppQueryClient().getDefaultOptions().queries!.retry as (
    failures: number,
    error: unknown,
  ) => boolean;
  expect(retry(0, { response: { status: 403 } })).toBe(false);
  expect(retry(2, { response: { status: 503 } })).toBe(true);
  expect(retry(0, network())).toBe(true);
  expect(retry(1, network())).toBe(false);
});
