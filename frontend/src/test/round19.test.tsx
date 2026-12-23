import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FoodSearchResultsList } from '../components/food/FoodSearchResultsList';
import type { FoodLog } from '../types/api';
import { SentCheckin } from '../components/checkin/SentCheckin';
import type { Checkin } from '../lib/coach/checkins';
import { marksToAdd, newPowerMeet, type PowerMeet } from '../lib/coach/powerMeets';
import type { PowerMark, PowerProfile } from '../lib/coach/powerlifting';
import { noteWith } from '../lib/workout/historySearch';
import type { CompletedWorkout } from '../lib/workout/types';

describe('marks from a meet', () => {
  const meet = (date: string, pending = false): PowerMeet => {
    const base = newPowerMeet('link', { equipment: 'CLASSIC', federation: '' } as PowerProfile);
    const kilos = { SQUAT: [180, 190, 200], BENCH: [100, 105, 110], DEADLIFT: [220, 230, 240] };
    return {
      ...base,
      id: 'meet',
      content: {
        ...base.content,
        name: 'Copa',
        date,
        attempts: base.content.attempts.map((a) => ({
          ...a,
          actualKg: kilos[a.lift][a.number - 1],
          result:
            a.number === 3
              ? pending && a.lift === 'DEADLIFT'
                ? 'PENDING'
                : 'INVALID'
              : a.lift === 'BENCH'
                ? 'INVALID'
                : 'VALID',
        })),
      },
    };
  };
  const today = '2026-12-23';
  const kg = (marks: PowerMark[]) => marks.map((m) => [m.lift, m.kg]);

  it('takes the best valid attempt of each lift, once', () => {
    const marks = marksToAdd(meet('2026-12-20'), [], today);
    expect(kg(marks)).toEqual([
      ['SQUAT', 190],
      ['DEADLIFT', 230],
    ]);
    expect(marks[0]).toMatchObject({
      date: '2026-12-20',
      context: 'COMPETITION',
      reference: 'Copa',
    });
    expect(kg(marksToAdd(meet('2026-12-20'), [marks[0]], today))).toEqual([['DEADLIFT', 230]]);
    expect(marksToAdd(meet('2026-12-20'), marks, today)).toEqual([]);
  });

  it('waits for the last attempt on the day, and for the day itself', () => {
    expect(marksToAdd(meet('2026-12-24'), [], today)).toEqual([]);
    expect(marksToAdd(meet(today, true), [], today)).toEqual([]);
    expect(marksToAdd(meet(today), [], today)).toHaveLength(2);
  });
});

it('shows the piece of the note that was looked for', () => {
  const workout = (name: string, notes?: string) => ({ name, notes }) as CompletedWorkout;
  const long = 'Calenté bien y las primeras series fueron fáciles, luego molestia en la rodilla';
  expect(noteWith(workout('Pierna', long), 'RODILLA')).toMatch(/^….*rodilla$/);
  expect(noteWith(workout('Pierna', 'Rodilla bien'), 'rodilla')).toBe('Rodilla bien');
  expect(noteWith(workout('Rodilla', 'Rodilla bien'), 'rodilla')).toBeUndefined();
  expect(noteWith(workout('Pierna'), 'rodilla')).toBeUndefined();
});

it('reads the messages of a check-in in the order they were written', () => {
  const checkin = {
    answers: [],
    updatedAt: '2026-12-20T10:00:00Z',
    coachReply: 'Tercera',
    repliedAt: '2026-12-20T09:00:00Z',
    updates: [
      { role: 'COACH', body: 'Primera', createdAt: '2026-12-18T09:00:00Z' },
      { role: 'CLIENT', body: 'Segunda', createdAt: '2026-12-19T09:00:00Z' },
    ],
  } as unknown as Checkin;
  render(<SentCheckin checkin={checkin} />);
  expect(screen.getAllByText(/^(Primera|Segunda|Tercera)$/).map((p) => p.textContent)).toEqual([
    'Primera',
    'Segunda',
    'Tercera',
  ]);
});

it('a plate noted by its kcal keeps them, though a basic food is called the same', () => {
  const log = {
    id: 1,
    product: 'Hummus',
    quantity: 100,
    kcal: 250,
    portionsJson: JSON.stringify([{ label: 'ración', amount: 100 }]),
  } as unknown as FoodLog;
  const list = (recentLogs: FoodLog[], query = '') => (
    <FoodSearchResultsList
      query={query}
      savedFoods={[]}
      recentLogs={recentLogs}
      offResults={[]}
      onSelectSaved={vi.fn()}
      onSelectRecent={vi.fn()}
      onSelectOff={vi.fn()}
      onOpenManual={vi.fn()}
    />
  );
  const { container, rerender } = render(list([log]));
  expect(container.textContent).toContain('250');
  // Looked for, the basic one is there as well.
  rerender(list([log], 'hummus'));
  expect(screen.getByText('Alimentos básicos')).toBeInTheDocument();
});
