import { cleanup, createEvent, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useSheetDrag } from '../hooks/use-sheet-drag';

const close = vi.fn();
function Sheet() {
  return (
    <div ref={useSheetDrag(close)} data-testid="sheet">
      <div data-testid="list">Lista</div>
      <input aria-label="Nombre" />
    </div>
  );
}
const pull = async (from: HTMLElement, dy: number) => {
  const at = (y: number) => ({ touches: [{ clientX: 10, clientY: y }] });
  fireEvent.touchStart(from, at(100));
  fireEvent.touchMove(from, at(100 + dy));
  await new Promise((next) => setTimeout(next, 100)); // held: not a throw
  fireEvent.touchEnd(from, { touches: [] });
};

afterEach(() => {
  cleanup();
  close.mockClear();
});

it('closes when pulled far enough, and goes back when it is not', async () => {
  render(<Sheet />);
  const sheet = screen.getByTestId('sheet');
  await pull(sheet, 50);
  await waitFor(() => expect(sheet.style.transform).toBe(''));
  expect(close).not.toHaveBeenCalled();
  await pull(sheet, 120);
  await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
});

it('takes a quick pull as a throw, but not a brush', async () => {
  render(<Sheet />);
  const sheet = screen.getByTestId('sheet');
  const quick = (dy: number) => {
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', at: number, y?: number) => {
      const touches = y === undefined ? [] : [{ clientX: 10, clientY: y }];
      const event = createEvent[type](sheet, { touches });
      Object.defineProperty(event, 'timeStamp', { value: at });
      fireEvent(sheet, event);
    };
    send('touchStart', 1000, 100);
    send('touchMove', 1010, 100 + dy);
    send('touchEnd', 1015);
  };
  quick(12);
  await waitFor(() => expect(sheet.style.transform).toBe(''));
  expect(close).not.toHaveBeenCalled();
  quick(45);
  await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
  expect(sheet.style.transform).toBe('translateY(100%)');
});

it('leaves the gesture to a list that is scrolled, and to the fields', async () => {
  render(<Sheet />);
  const list = screen.getByTestId('list');
  list.scrollTop = 40;
  await pull(list, 200);
  await pull(screen.getByLabelText('Nombre'), 200);
  await new Promise((next) => setTimeout(next, 250));
  expect(close).not.toHaveBeenCalled();
});
