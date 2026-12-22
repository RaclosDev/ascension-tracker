import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { isAppBusy, watchTypedForms } from '../lib/appBusy';

const workout = vi.hoisted(() => ({ active: null as object | null }));
vi.mock('../lib/workout/store', () => ({ useWorkoutStore: { getState: () => workout } }));

beforeAll(() => watchTypedForms());
afterEach(() => {
  document.body.innerHTML = '';
  workout.active = null;
});

const type = (field: HTMLInputElement, value: string) => {
  field.focus();
  field.value = value;
  field.dispatchEvent(new Event('input', { bubbles: true }));
};

it('a new version may come in when nothing would be lost', async () => {
  document.body.innerHTML = '<input value="80">';
  expect(await isAppBusy()).toBe(false);
});

it('waits while a field has something written, and not once it is as it was or gone', async () => {
  document.body.innerHTML = '<input value="80">';
  const field = document.querySelector('input')!;
  type(field, '81');
  expect(await isAppBusy()).toBe(true);
  type(field, '80');
  expect(await isAppBusy()).toBe(false);
  type(field, '82');
  field.remove();
  expect(await isAppBusy()).toBe(false);
});

it('waits for an open dialog and for a session in progress', async () => {
  document.body.innerHTML = '<div role="dialog"></div>';
  expect(await isAppBusy()).toBe(true);
  document.body.innerHTML = '';
  workout.active = {};
  expect(await isAppBusy()).toBe(true);
});
