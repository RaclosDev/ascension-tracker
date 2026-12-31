import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { TrackingLadder } from '../components/tracking/TrackingLadder';
import { getMondayStr } from '../utils/trackingHelpers';
import type { WeekData } from '../types/tracking';

const day = (weight: number | null) => ({ weight, steps: weight && 8432, calories: null });
const week = (weekStart: string, averageWeight: number): WeekData => ({
  weekStart,
  averageWeight,
  deltaWeight: -0.4,
  averageSteps: 8432,
  deltaSteps: 120,
  averageCalories: null,
  deltaCalories: null,
  days: [day(81.25), day(null), day(80.6), day(null), day(null), day(null), day(null)],
});
const weeks = [week('2026-01-05', 82), week(getMondayStr(), 80.6)];
const first = (average: number) => ({ ...week('2026-01-05', average), deltaWeight: null });
const bare = (weekStart: string, over: Partial<WeekData>): WeekData => ({
  ...week(weekStart, 0),
  averageWeight: null,
  deltaWeight: null,
  averageSteps: null,
  deltaSteps: null,
  days: Array.from({ length: 7 }, () => ({ weight: null, steps: null, calories: null })),
  ...over,
});

describe('TrackingLadder', () => {
  it('keeps the current week open and past weeks collapsed until tapped', () => {
    render(<TrackingLadder weeks={weeks} metrics={['weight']} onOpenDay={vi.fn()} />);

    expect(screen.queryByRole('button', { name: /lunes 5 de enero/ })).toBeNull();
    expect(screen.getAllByRole('button', { name: /^\S+ \d+ de \p{L}+( de \d{4})?:/u }).length).toBe(
      7,
    );

    fireEvent.click(screen.getByRole('button', { expanded: false }));
    expect(screen.getByRole('button', { name: /lunes 5 de enero: ?L 5 ?81,3 ?kg/ })).toBeTruthy();
  });

  it('shows every picked metric for a day and opens that day', () => {
    const onOpenDay = vi.fn();
    render(<TrackingLadder weeks={weeks} metrics={['weight', 'steps']} onOpenDay={onOpenDay} />);

    fireEvent.click(screen.getByRole('button', { expanded: false }));
    const monday = screen.getByRole('button', {
      name: /lunes 5 de enero: ?L 5 ?81,3 ?kg ?8.?432 ?pasos/,
    });
    expect(monday.textContent).toContain('8.432');

    fireEvent.click(monday);
    expect(onOpenDay).toHaveBeenCalledWith(
      expect.objectContaining({ dateStr: '2026-01-05', dayName: 'Lun' }),
    );
  });

  it('averages the kcal logged this week, as the coach sees them', () => {
    const now = { ...week(getMondayStr(), 80.6), averageCalories: 1980 };
    render(<TrackingLadder weeks={[now]} metrics={['weight', 'calories']} onOpenDay={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Kcal' })).toHaveTextContent('1.980 kcal');
  });

  it.each([
    ['lose', 'good'],
    ['gain', null],
    ['maintain', null],
  ] as const)('with a goal to %s, losing weight reads as %s', (goal, tone) => {
    render(
      <TrackingLadder
        weeks={[first(82), week('2026-01-12', 81.6), week(getMondayStr(), 80.6)]}
        metrics={['weight']}
        onOpenDay={vi.fn()}
        weightGoal={goal}
      />,
    );
    expect(screen.getByText('−0,4').getAttribute('data-tone')).toBe(tone);
  });

  it('takes the change from the averages as they read: 72,3 after 72,3 is no change', () => {
    const near = [first(72.26), week('2026-01-12', 72.34), week(getMondayStr(), 72.5)];
    render(<TrackingLadder weeks={near} metrics={['weight']} onOpenDay={vi.fn()} />);
    expect(screen.getByText('0,0')).toBeInTheDocument();
  });

  it('is led by the first figure that has something, and shows it', () => {
    render(
      <TrackingLadder
        weeks={[bare(getMondayStr(), { averageCalories: 570 })]}
        metrics={['weight', 'steps', 'calories']}
        onOpenDay={vi.fn()}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Kcal al día de esta semana' })).toBeInTheDocument();
    expect(screen.getByText('570')).toBeInTheDocument();
    // Nothing to draw with a single week.
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('says the year of another year and puts a long stretch without records in one row', () => {
    const from = new Date(new Date().getFullYear() - 1, 9, 6);
    const mondays = Array.from({ length: 6 }, (_, i) =>
      getMondayStr(new Date(from.getFullYear(), 9, 6 + 7 * i)),
    );
    const year = from.getFullYear();
    render(
      <TrackingLadder
        weeks={[
          week(mondays[0], 82),
          ...mondays.slice(1).map((monday) => bare(monday, {})),
          week(getMondayStr(), 80),
        ]}
        metrics={['weight']}
        onOpenDay={vi.fn()}
      />,
    );
    const gap = screen.getByRole('button', { name: /5 semanas sin registros/ });
    expect(gap).toHaveTextContent(String(year));
    expect(screen.queryByText('Sin registros')).toBeNull();
    fireEvent.click(gap);
    expect(screen.getAllByText('Sin registros')).toHaveLength(5);
    fireEvent.click(gap);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`${year}.*82,0`) }));
    expect(screen.getAllByRole('button', { name: new RegExp(`lunes .* de ${year}`) })).toHaveLength(
      1,
    );
  });

  it('a week with steps but no weigh-in lacks only the weight', () => {
    const past = [bare('2026-01-05', { averageSteps: 9762 }), bare('2026-01-12', {})];
    render(
      <TrackingLadder
        weeks={[...past, week(getMondayStr(), 80)]}
        metrics={['weight', 'steps']}
        onOpenDay={vi.fn()}
      />,
    );
    expect(screen.getByText('Sin peso')).toBeInTheDocument();
    expect(screen.getByText('Sin registros')).toBeInTheDocument();
  });
});
