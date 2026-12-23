import { afterEach, beforeEach, expect, it } from 'vitest';
import { watchNumbers } from '../lib/selectNumbers';

let stop: () => void;
const add = (html: string) => {
  document.body.innerHTML = html;
  return document.querySelector('input')!;
};
beforeEach(() => {
  stop = watchNumbers();
});
afterEach(() => {
  stop();
  document.body.innerHTML = '';
});

it('abrir una casilla con cifra la selecciona entera, también si el dedo suelta la selección', () => {
  const box = add('<input inputmode="decimal" value="79,45">');
  box.focus();
  expect([box.selectionStart, box.selectionEnd]).toEqual([0, 5]);
  box.setSelectionRange(2, 2);
  box.click();
  expect([box.selectionStart, box.selectionEnd]).toEqual([0, 5]);
});

it('el segundo toque deja el cursor donde se toca, y lo elegido arrastrando se respeta', () => {
  const box = add('<input inputmode="decimal" value="79,45">');
  box.focus();
  box.setSelectionRange(1, 3);
  box.click();
  expect([box.selectionStart, box.selectionEnd]).toEqual([1, 3]);
  box.setSelectionRange(2, 2);
  box.click();
  expect([box.selectionStart, box.selectionEnd]).toEqual([2, 2]);
});

it('los textos no se tocan', () => {
  const box = add('<input value="Pollo con arroz">');
  box.focus();
  box.setSelectionRange(3, 3);
  box.click();
  expect([box.selectionStart, box.selectionEnd]).toEqual([3, 3]);
});
