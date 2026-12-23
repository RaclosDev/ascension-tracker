import { expect, it } from 'vitest';
import {
  freshGroups,
  groupNumbers,
  joinNext,
  moveRow,
  removeRow,
  split,
  supersetActions,
} from './supersetGroups';

type Row = { name: string; supersetId?: string | null };
/** «a1 b1 c»: a and b in turns, c on its own. */
const rows = (text: string): Row[] =>
  text.split(' ').map((word) => ({ name: word[0], supersetId: word[1] ?? null }));
const show = (list: Row[]) =>
  list.map((row, i) => row.name + (groupNumbers(list)[i] ?? '')).join(' ');

it('joins an exercise with the next, grows the group and makes two that touch one', () => {
  expect(show(joinNext(rows('a b c'), 0))).toBe('a1 b1 c');
  expect(show(joinNext(rows('a1 b1 c'), 1))).toBe('a1 b1 c1');
  expect(show(joinNext(rows('a b1 c1'), 0))).toBe('a1 b1 c1');
  expect(show(joinNext(rows('a1 b1 c2 d2'), 1))).toBe('a1 b1 c1 d1');
  expect(show(joinNext(rows('a b'), 1))).toBe('a b');
});

it('separates without leaving anyone paired with nobody', () => {
  expect(show(split(rows('a1 b1 c'), 0))).toBe('a b c');
  expect(show(split(rows('a1 b1 c1'), 0))).toBe('a b1 c1');
  expect(show(split(rows('a1 b1 c1 d1'), 1))).toBe('a1 b1 c2 d2');
  expect(show(split(rows('a b1 c1'), 2))).toBe('a b c');
});

it('undoes the pair when one goes, and only that one', () => {
  expect(show(removeRow(rows('a1 b1 c'), 0))).toBe('b c');
  expect(show(removeRow(rows('a1 b1 c1'), 1))).toBe('a1 c1');
  expect(show(removeRow(rows('a1 b c1'), 1))).toBe('a1 c1');
});

it('moves past a group as a whole, inside it in order, and out of it alone', () => {
  expect(show(moveRow(rows('a1 b1 c'), 2, -1))).toBe('c a1 b1');
  expect(show(moveRow(rows('a b1 c1'), 0, 1))).toBe('b1 c1 a');
  expect(show(moveRow(rows('a1 b1 c'), 0, 1))).toBe('b1 a1 c');
  expect(show(moveRow(rows('a1 b1 c'), 1, 1))).toBe('a c b');
  expect(show(moveRow(rows('a1 b1 c1 d'), 2, 1))).toBe('a1 b1 d c');
  // Two a coach paired apart stay paired when another moves.
  expect(show(moveRow(rows('a1 b c1 d e'), 4, -1))).toBe('a1 b c1 e d');
});

it('offers one thing per exercise', () => {
  const list = rows('a1 b1 c');
  expect(list.map((_, i) => supersetActions(list, i))).toEqual([['split'], ['split', 'join'], []]);
  expect(supersetActions(rows('a b1 c1'), 2)).toEqual(['split']);
  expect(supersetActions(rows('a b'), 0)).toEqual(['join']);
});

it('gives each session ids of its own', () => {
  const turns = freshGroups();
  const again = freshGroups();
  expect(turns(1)).toEqual(turns(1));
  expect(turns(1)).not.toEqual(turns(2));
  expect(turns(1)).not.toEqual(again(1));
  expect(turns(null)).toEqual({});
});
