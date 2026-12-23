import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { DayFacts } from '../components/coach/calendar/DayFacts';
import type { CoachClient } from '../lib/coach/api';
import type { CalendarDay } from '../lib/coach/calendar';

const link = {
  linkId: 'l1',
  permissions: { training: true, nutrition: true, body: true },
} as unknown as CoachClient;
const day = {
  date: '2026-12-28',
  weekStart: '2026-12-28',
  dayIndex: 1,
  today: false,
  past: false,
  session: null,
  workouts: [],
  updates: [],
  checkin: null,
  comment: null,
} as unknown as CalendarDay;
const show = (over: Partial<CalendarDay> = {}) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <DayFacts day={{ ...day, ...over }} link={link} only="training" />
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe('the facts of a day in Planificación', () => {
  it('leaves no empty box on a day still to come', () => {
    expect(show().container).toBeEmptyDOMElement();
  });

  it('keeps what the athlete wrote and, once past, whether they trained', () => {
    show({ comment: 'Buen trabajo', past: true });
    expect(screen.getByText('Buen trabajo')).toBeInTheDocument();
    expect(screen.getByText('Sin entreno registrado.')).toBeInTheDocument();
  });
});
