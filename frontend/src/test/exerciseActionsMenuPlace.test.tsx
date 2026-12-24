import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ExerciseActionsMenu } from '@/components/workout/ExerciseActionsMenu';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each([
  ['down with room under it', 844, 200, 300, 'down'],
  ['up with room only over it', 844, 600, 300, 'up'],
  ['up and scrolling on a low screen, never past the top', 664, 332, 379, 'up'],
  ['down and scrolling when there is more room there', 664, 233, 379, 'down'],
  ['down whole on a low screen when it fits', 640, 219, 241, 'down'],
])('the menu of a session exercise opens %s', (_, screenHeight, top, height, side) => {
  vi.stubGlobal('innerHeight', screenHeight);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(300, top, 44, 44),
  );
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(height);
  render(<ExerciseActionsMenu index={1} total={3} onMove={vi.fn()} onRemove={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Opciones del ejercicio' }));

  const { style } = screen.getByRole('group', { name: 'Opciones del ejercicio' });
  const shown = Math.min(height, parseFloat(style.maxHeight) || Infinity);
  const up = style.bottom !== 'auto' && style.bottom !== '';
  const start = up ? screenHeight - parseFloat(style.bottom) - shown : parseFloat(style.top);
  expect(up ? 'up' : 'down').toBe(side);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(start + shown).toBeLessThanOrEqual(screenHeight);
  if (shown < height) expect(style.overflowY).toBe('auto');
});
