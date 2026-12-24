import { expect, it } from 'vitest';
import { mergeMeals, toSave } from '../lib/nutrition/mergeMeals';

const meals = (...names: string[]) =>
  names.map((name, sortOrder) => ({ id: name.charCodeAt(0), name, sortOrder }));
const names = (list: { name: string }[]) => list.map(({ name }) => name).join('');
const before = meals('A', 'B', 'C');
const [a, b, c] = before;

it('keeps the order of the server unless it was changed here', () => {
  expect(names(mergeMeals(before, before, meals('C', 'A', 'B')))).toBe('CAB');
  expect(names(mergeMeals(before, [b, a, c], meals('A', 'C', 'B', 'D')))).toBe('BACD');
});

it('puts a new one where it was left, and does not bring back one deleted elsewhere', () => {
  const added = { name: 'N', draft: 'n' };
  expect(names(mergeMeals(before, [a, added, b, c], meals('C', 'A', 'D')))).toBe('CAND');
  expect(names(mergeMeals(before, [added, a, b, c], before))).toBe('NABC');
});

it('sends a macro that was emptied, and nothing when nothing changed', () => {
  const had = [{ ...a, fixedProtein: 30 }];
  const merged = mergeMeals(had, [{ ...a, fixedProtein: null as unknown as undefined }], had);
  expect(toSave(merged, had)).toMatchObject([{ id: a.id, fixedProtein: null }]);
  expect(toSave(mergeMeals(before, before, before), before)).toEqual([]);
});
