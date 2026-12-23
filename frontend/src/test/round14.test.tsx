import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import api from '../api/client';
import { Select } from '../components/ui/select';
import { withDayValue, withWaiting } from '../hooks/useCalendarEntries';
import { startsFor } from '../lib/coach/assignMany';
import type { Program } from '../lib/coach/coachPrograms';
import { shiftWeek, weekDate } from '../lib/coach/weeks';
import { cleanDuration, clockMinutes, clockText, completedSets } from '../lib/workout/format';
import { doseUnit } from '../lib/workout/hold';
import type { RecentExercise } from '../lib/workout/types';
import { isFoodRegistered } from '../utils/nutritionHelpers';
import { stepInput } from '../utils/trackingMutations';

it('reads the time of a run always as a clock', () => {
  expect(clockText('30')).toBe('30:00');
  expect(clockText('24.5')).toBe('24:30');
  expect(clockText('90')).toBe('1:30:00');
  expect(clockText('28:00')).toBe('28:00');
  expect(clockText('')).toBe('');
  expect(clockMinutes('1:30:00')).toBe(90);
  expect(cleanDuration('24,5')).toBe('24:30');
  expect(cleanDuration('2530')).toBe('25:30');
});

it('counts a set the same way everywhere: a missed lift is not one', () => {
  const sets = [
    { completed: true, reps: '5', weight: '70' },
    { completed: true, reps: '0', weight: '70' },
    { completed: false, reps: '', weight: '' },
  ];
  expect(completedSets([{ exerciseId: 'a', sets }] as unknown as RecentExercise[])).toBe(1);
});

it('an own exercise says what it counts in its id, whatever its name', () => {
  expect(doseUnit({ exerciseId: 's-1', exerciseName: 'Aro' })).toBe('s');
  expect(doseUnit({ exerciseId: 'min-1', exerciseName: 'Aro' })).toBe('min');
  expect(doseUnit({ exerciseId: 'reps-1', exerciseName: 'Plancha', muscle: 'cardio' })).toBe('');
  expect(doseUnit({ exerciseId: '1', exerciseName: 'Plancha' })).toBe('s');
});

it('knows a recipe already saved by the name the diary gives it', () => {
  expect(isFoodRegistered('Pasta (Receta)', [], [{ name: 'Pasta' }])).toBe(true);
  expect(isFoodRegistered('Pasta (Dia)', [], [{ name: 'Pasta' }])).toBe(false);
});

it('steps are added from none, not from another day', () => {
  expect(stepInput('steps', '', 1000, 8496)).toBe('1.000');
  expect(stepInput('weight', '', 0.1, 80)).toBe('80,1');
});

it('what waits for a network counts in its day, even as the first of its week', () => {
  const weeks = withWaiting([], 'weight', [
    { id: 'weights:2026-12-23', url: '/weights', body: { date: '2026-12-23', weight: 80 } },
    { id: 'steps:2026-12-23', url: '/steps', body: { date: '2026-12-23', steps: 9 } },
  ]);
  expect(weeks).toMatchObject([
    { weekStart: '2026-12-21', days: [null, null, 80, null, null, null, null] },
  ]);
  expect(withDayValue([], '2026-12-23', null)).toEqual([]);
});

it('typing in a list looks for the whole word, accents aside', () => {
  render(
    <Select aria-label="Músculo" value="" onChange={vi.fn()}>
      <option value="h">Hombros</option>
      <option value="p">Pecho</option>
      <option value="c">Cuádriceps</option>
      <option value="g">Glúteos</option>
    </Select>,
  );
  const [first] = screen.getAllByRole('menuitemradio', { hidden: true });
  first.focus();
  for (const key of 'Pecho') fireEvent.keyDown(document.activeElement!, { key });
  expect(document.activeElement).toHaveTextContent('Pecho');
});

it('a draft months ahead is not a free week to apply a template', async () => {
  const draft = shiftWeek(weekDate(), 14);
  vi.spyOn(api, 'get').mockImplementation((url, config) => {
    if (url.endsWith('/programs')) return Promise.resolve({ data: [] });
    const from = (config!.params as { from: string }).from;
    return Promise.resolve({
      data: {
        weeks: Array.from({ length: 12 }, (_, i) => ({
          weekStart: shiftWeek(from, i),
          version: shiftWeek(from, i) === draft ? 1 : 0,
          content: { program: { days: [{}] }, privateNotes: '' },
        })),
      },
    });
  });
  const starts = await startsFor('l', { weeks: 1, days: [] } as unknown as Program);
  expect(starts).toHaveLength(16);
  expect(starts).not.toContain(draft);
  expect(new Set(starts).size).toBe(16);
});
