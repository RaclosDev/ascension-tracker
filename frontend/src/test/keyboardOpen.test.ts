import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { watchKeyboard } from '../lib/keyboardOpen';

const open = () => document.body.classList.contains('keyboard-open');
let stop: () => void;
beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '<input id="a"><input id="b"><button>Guardar</button>';
  stop = watchKeyboard();
});
afterEach(() => {
  stop();
  vi.useRealTimers();
  document.body.className = '';
  document.body.innerHTML = '';
});

it('keeps the bottom bar away until the press on a button is over', () => {
  const field = document.querySelector<HTMLInputElement>('#a')!;
  const button = document.querySelector('button')!;
  field.focus();
  expect(open()).toBe(true);
  button.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  button.focus();
  vi.runAllTimers();
  expect(open()).toBe(true);
  button.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  expect(open()).toBe(true);
  vi.runAllTimers();
  expect(open()).toBe(false);
});

it('does not bring it back between two fields, and does once typing is over', () => {
  document.querySelector<HTMLInputElement>('#a')!.focus();
  document.querySelector<HTMLInputElement>('#b')!.focus();
  vi.runAllTimers();
  expect(open()).toBe(true);
  document.querySelector<HTMLInputElement>('#b')!.blur();
  vi.runAllTimers();
  expect(open()).toBe(false);
});
