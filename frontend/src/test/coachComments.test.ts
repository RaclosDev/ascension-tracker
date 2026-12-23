import { beforeEach, expect, it } from 'vitest';
import { markCommentsRead, unreadComment, type CoachComment } from '../lib/coach/checkins';

const said = (over: Partial<CoachComment>): CoachComment => ({
  workoutId: 'w1',
  day: null,
  text: 'Bien',
  updatedAt: '2026-12-22T10:00:00Z',
  ...over,
});
beforeEach(() => localStorage.clear());

it('tells the latest not read, and again when it is changed', () => {
  const list = [said({}), said({ workoutId: null, day: '2026-12-20' })];
  expect(unreadComment(list)).toBe(list[0]);
  markCommentsRead([{ about: 'w1', updatedAt: list[0].updatedAt }]);
  expect(unreadComment(list)).toBe(list[1]);
  markCommentsRead([{ about: '2026-12-20', updatedAt: list[1].updatedAt }]);
  expect(unreadComment(list)).toBeUndefined();
  expect(unreadComment([said({ updatedAt: '2026-12-22T11:00:00Z' })])).toBeDefined();
  expect(unreadComment(undefined)).toBeUndefined();
});

it('forgets the oldest marks and survives broken storage', () => {
  markCommentsRead(
    Array.from({ length: 80 }, (_, i) => ({ about: `w${i}`, updatedAt: '2026-12-22T10:00:00Z' })),
  );
  expect(unreadComment([said({ workoutId: 'w79' })])).toBeUndefined();
  expect(unreadComment([said({ workoutId: 'w0' })])).toBeDefined();
  localStorage.setItem('ascension_comments_read', '{');
  expect(unreadComment([said({})])).toBeDefined();
});
