import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { addDays, format, parseISO } from 'date-fns';
import api from '../api/client';
import { NutritionDiary } from '../components/coach/NutritionDiary';
import { shiftWeek, weekDate } from '../lib/coach/weeks';

vi.mock('../api/client', () => ({
  default: { get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() },
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { email: 'coach@test' } }) }));

const week = shiftWeek(weekDate(), -1);
const target = { kcal: 2000, protein: 180, carbs: 158, fat: 72 };
/** kcal and protein of each day, Monday first. */
const days: [number, number][] = [
  [1919, 56],
  [1500, 170],
  [1700, 90],
  [1400, 150],
  [2000, 180],
  [2300, 60],
  [1990, 161],
];

beforeEach(() => {
  vi.mocked(api).get.mockImplementation(async (url) => ({
    data: url.includes('adherence')
      ? [
          {
            weekStart: week,
            plannedDays: 7,
            days: days.map(([kcal, protein], i) => ({
              date: format(addDays(parseISO(week), i), 'yyyy-MM-dd'),
              dayType: 'TRAINING',
              target,
              intake: { kcal, protein, carbs: 100, fat: 50 },
            })),
          },
        ]
      : url.endsWith('/targets') || url.includes('settings')
        ? null
        : [],
  }));
});
afterEach(cleanup);

it('says what is off, and of several the one furthest from its target', async () => {
  const { container } = render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={[`/?semana=${week}`]}>
        <NutritionDiary linkId="l1" />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await screen.findAllByText('Fuera de objetivo');
  const notes = [...container.querySelectorAll('.diary-day')].map(
    (day) => day.querySelector('.diary-day-diff')?.textContent ?? null,
  );
  expect(notes).toEqual([
    'Proteína −69 %',
    '−25 %',
    'Proteína −50 %',
    '−30 %',
    null,
    'Proteína −67 %',
    'Proteína −11 %',
  ]);
});
