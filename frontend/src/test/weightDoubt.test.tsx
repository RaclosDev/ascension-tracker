import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, expect, it, vi } from 'vitest';

const post = vi.hoisted(() => vi.fn());
vi.mock('../api/client', () => ({ default: { post, delete: vi.fn() } }));

import { QuickWeightCard } from '../components/dashboard/QuickWeightCard';
import { farFromLast } from '../utils/weightHelper';

const known = [
  { date: '2026-11-26', weight: 79.5 },
  { date: '2026-11-25', weight: 97 },
];

beforeEach(() => {
  vi.clearAllMocks();
  post.mockResolvedValue({});
});

it('compares with the last weigh-in of the two weeks before that day, and only beyond 10 %', () => {
  expect(farFromLast(97.5, '2026-11-27', known)).toBe(79.5);
  expect(farFromLast(87.4, '2026-11-27', known)).toBeNull();
  // Correcting an older day looks at what came before it, never after.
  expect(farFromLast(79.5, '2026-11-26', known)).toBe(97);
  expect(farFromLast(150, '2026-11-25', known)).toBeNull();
  // Too long ago to tell a slip from a real change, or never weighed.
  expect(farFromLast(150, '2026-12-11', known)).toBeNull();
  expect(farFromLast(150, '2026-11-27', [])).toBeNull();
});

it('asks once about a slip, forgets it when the figure is edited and saves on the second tap', async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <QuickWeightCard todayDateStr="2026-11-27" weights={known} hasTodayWeight={false} />
    </QueryClientProvider>,
  );
  const field = screen.getByLabelText('Peso corporal de hoy en kilogramos');
  fireEvent.change(field, { target: { value: '97,5' } });
  fireEvent.click(screen.getByRole('button', { name: 'Registrar peso corporal de hoy' }));
  expect(screen.getByRole('alert')).toHaveTextContent('¿97,5 kg? El último fue 79,5.');
  expect(post).not.toHaveBeenCalled();

  fireEvent.change(field, { target: { value: '97,6' } });
  expect(screen.queryByRole('alert')).toBeNull();
  fireEvent.keyDown(field, { key: 'Enter' });
  expect(post).not.toHaveBeenCalled();
  // The second half of a double tap is not an answer.
  fireEvent.click(screen.getByRole('button', { name: 'Guardar igual' }));
  expect(post).not.toHaveBeenCalled();
  await new Promise((done) => setTimeout(done, 650));
  fireEvent.click(screen.getByRole('button', { name: 'Guardar igual' }));
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith('/weights', { date: '2026-11-27', weight: 97.6 }),
  );
});
