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
  const list = [
    said({}),
    said({ workoutId: null, day: '2026-12-20', updatedAt: '2026-12-21T09:00:00Z' }),
  ];
  expect(unreadComment(list)).toBe(list[0]);
  markCommentsRead([list[0]]);
  expect(unreadComment(list)).toBe(list[1]);
  markCommentsRead([list[1]]);
  expect(unreadComment(list)).toBeUndefined();
  expect(unreadComment([said({ updatedAt: '2026-12-22T11:00:00Z' })])).toBeDefined();
  expect(unreadComment(undefined)).toBeUndefined();
});

it('forgets the oldest marks and survives broken storage', () => {
  const at = (second: number) => `2026-12-22T10:00:00.${100 + second}Z`;
  markCommentsRead(Array.from({ length: 80 }, (_, i) => ({ updatedAt: at(i) })));
  expect(unreadComment([said({ updatedAt: at(79) })])).toBeUndefined();
  expect(unreadComment([said({ updatedAt: at(0) })])).toBeDefined();
  localStorage.setItem('ascension_comments_read', '{');
  expect(unreadComment([said({})])).toBeDefined();
});
