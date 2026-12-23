import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { useSwipe } from '@/hooks/use-swipe';

let renders = 0;
let view: ReturnType<typeof render>;
function Row({ off = false }) {
  const { holder, swiped, handlers } = useSwipe(off);
  renders++;
  return (
    <div ref={holder} data-testid="holder">
      <div {...handlers} data-testid="row" data-swiped={swiped}>
        <input aria-label="Kg" />
      </div>
    </div>
  );
}
const at = (x: number, y = 100) => ({ clientX: x, clientY: y });
const finger = (x: number, y = 100) => ({ touches: [at(x, y)], changedTouches: [at(x, y)] });
const parts = () => ({ holder: screen.getByTestId('holder'), row: screen.getByTestId('row') });
const swipe = (holder: HTMLElement) => (holder.firstElementChild as HTMLElement).style.transform;

beforeEach(() => {
  renders = 0;
  view = render(<Row />);
});
afterEach(cleanup);

it('follows the finger without rendering and stays open past the threshold', () => {
  const { holder, row } = parts();
  fireEvent.touchStart(row, finger(200));
  for (const x of [180, 170, 150]) fireEvent.touchMove(row, finger(x));
  expect(swipe(holder)).toBe('translateX(-50px)');
  expect(holder).toHaveAttribute('data-uncovered');
  expect(renders).toBe(1);
  fireEvent.touchEnd(row, finger(150));
  expect(swipe(holder)).toBe('translateX(-72px)');
  expect(row).toHaveAttribute('data-swiped', 'true');
  fireEvent.click(row);
  expect(row).toHaveAttribute('data-swiped', 'true');
  fireEvent.click(row);
  expect(swipe(holder)).toBe('translateX(0px)');
  expect(row).toHaveAttribute('data-swiped', 'false');
});

it('goes back when it falls short, when it is cancelled and when the finger scrolls', () => {
  const { holder, row } = parts();
  fireEvent.touchStart(row, finger(200));
  fireEvent.touchMove(row, finger(175));
  fireEvent.touchEnd(row, finger(175));
  expect(swipe(holder)).toBe('translateX(0px)');
  fireEvent.touchStart(row, finger(200));
  fireEvent.touchMove(row, finger(140));
  fireEvent.touchCancel(row, finger(140));
  expect(swipe(holder)).toBe('translateX(0px)');
  fireEvent.touchStart(row, finger(200));
  fireEvent.touchMove(row, finger(195, 130));
  fireEvent.touchMove(row, finger(120, 130));
  expect(swipe(holder)).toBe('translateX(0px)');
  expect(row).toHaveAttribute('data-swiped', 'false');
});

it('works with the mouse and leaves it to the fields', () => {
  const { holder, row } = parts();
  fireEvent.mouseDown(screen.getByLabelText('Kg'), at(200));
  fireEvent.mouseMove(row, at(150));
  expect(swipe(holder)).toBe('');
  fireEvent.mouseDown(row, at(200));
  fireEvent.mouseMove(row, at(150));
  fireEvent.mouseUp(row, at(150));
  fireEvent.click(row);
  expect(row).toHaveAttribute('data-swiped', 'true');
});

it('goes back to its place when there is nothing left to uncover, and ignores a second finger', () => {
  const { holder, row } = parts();
  fireEvent.touchStart(row, finger(200));
  fireEvent.touchMove(row, finger(150));
  fireEvent.touchStart(row, finger(150));
  fireEvent.touchEnd(row, finger(150));
  expect(swipe(holder)).toBe('translateX(-72px)');
  view.rerender(<Row off />);
  expect(swipe(holder)).toBe('translateX(0px)');
  expect(row).toHaveAttribute('data-swiped', 'false');
});
