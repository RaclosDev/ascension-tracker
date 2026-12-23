import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ChartFrame } from '../components/ui/chart/ChartFrame';
import {
  nearest,
  smoothPath,
  spreadDays,
  stretches,
  thinOut,
} from '../components/ui/chart/chartMath';

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(344);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** The heights a path goes through and aims at. */
const heights = (d: string) => [...d.matchAll(/[\d.-]+,([\d.-]+)/g)].map((m) => Number(m[1]));

it('reads the points with the arrow keys', () => {
  render(
    <ChartFrame
      label="Peso"
      xDomain={[0, 2]}
      yDomain={[0, 10]}
      yTicks={[0, 10]}
      xTicks={() => []}
      points={[0, 1, 2]}
      tip={(i) => `punto ${i}`}
    >
      {() => null}
    </ChartFrame>,
  );
  const frame = screen.getByRole('img').parentElement!;
  fireEvent.keyDown(frame, { key: 'ArrowLeft' });
  expect(screen.getByText('punto 2')).toBeInTheDocument();
  fireEvent.keyDown(frame, { key: 'ArrowLeft' });
  expect(screen.getByText('punto 1')).toBeInTheDocument();
  fireEvent.keyDown(frame, { key: 'Escape' });
  expect(screen.queryByText('punto 1')).toBeNull();
});

it('draws a smooth line that never goes past the weights it joins', () => {
  const ys = [50, 10, 10, 90, 85];
  const d = smoothPath(ys.map((y, i) => ({ x: i * 20, y })));
  expect(d.startsWith('M0,50C')).toBe(true);
  expect(Math.min(...heights(d))).toBeGreaterThanOrEqual(10);
  expect(Math.max(...heights(d))).toBeLessThanOrEqual(90);
  expect(smoothPath([{ x: 0, y: 1 }])).toBe('');
  expect(
    smoothPath([
      { x: 0, y: 0 },
      { x: 30, y: 30 },
    ]),
  ).toBe('M0,0C10,10,20,20,30,30');
});

it('keeps the last date and drops the ones that would touch', () => {
  const ticks = [0, 25, 50, 75, 100].map((x) => ({ x }));
  expect(thinOut(ticks, 40).map((t) => t.x)).toEqual([0, 50, 100]);
  expect(thinOut(ticks, 500).map((t) => t.x)).toEqual([100]);
  expect(thinOut([], 40)).toEqual([]);
});

it('spreads the dates over the period, at midnight also across the change of hour', () => {
  const days = spreadDays(+new Date(2026, 9, 20), +new Date(2026, 9, 30), 3);
  expect(days.map((t) => [new Date(t).getDate(), new Date(t).getHours()])).toEqual([
    [20, 0],
    [25, 0],
    [30, 0],
  ]);
  expect(spreadDays(+new Date(2026, 9, 20), +new Date(2026, 9, 20))).toHaveLength(1);
});

it('cuts at the breaks and finds the closest point', () => {
  expect(stretches([1, 2, 0, 0, 3], (n) => n === 0)).toEqual([[1, 2], [3]]);
  expect(nearest([0, 10, 40], 24)).toBe(1);
});

function chart(onSwipe = vi.fn()) {
  render(
    <div onTouchEnd={onSwipe}>
      <ChartFrame
        label="Peso"
        xDomain={[0, 2]}
        yDomain={[80, 90]}
        yTicks={[80, 90]}
        xTicks={() => [{ at: 0, text: 'lun' }]}
        points={[0, 1, 2]}
        tip={(i) => `punto ${i}`}
      >
        {() => null}
      </ChartFrame>
    </div>,
  );
  return { el: screen.getByRole('img', { name: 'Peso' }), onSwipe };
}
// 344 wide, less 36 and 8: the points are at 36, 186 and 336.
const finger = (clientX: number, clientY = 50) => ({ touches: [{ clientX, clientY }] });

it('reads a point with a tap, and forgets it when touching elsewhere', () => {
  const { el } = chart();
  fireEvent.touchStart(el, finger(180));
  fireEvent.touchEnd(el);
  expect(screen.getByText('punto 1')).toBeInTheDocument();
  fireEvent.pointerDown(document.body);
  expect(screen.queryByText(/punto/)).toBeNull();
});

it('leaves a quick swipe to the page and runs along the points once held', () => {
  vi.useFakeTimers();
  const { el, onSwipe } = chart();
  fireEvent.touchStart(el, finger(300));
  // Not cancelled: the page still scrolls.
  expect(fireEvent.touchMove(el, finger(200))).toBe(true);
  fireEvent.touchEnd(el);
  expect(screen.queryByText(/punto/)).toBeNull();
  expect(onSwipe).toHaveBeenCalledTimes(1);

  fireEvent.touchStart(el, finger(300));
  act(() => vi.advanceTimersByTime(250));
  expect(screen.getByText('punto 2')).toBeInTheDocument();
  expect(fireEvent.touchMove(el, finger(60))).toBe(false);
  expect(screen.getByText('punto 0')).toBeInTheDocument();
  fireEvent.touchEnd(el);
  // Read, not swiped: the tab stays.
  expect(onSwipe).toHaveBeenCalledTimes(1);
});
