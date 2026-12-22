import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { BackCloses } from '../hooks/use-back-closes';

class FakeWatcher {
  static open: FakeWatcher[] = [];
  onclose: (() => void) | null = null;
  constructor() {
    FakeWatcher.open.push(this);
  }
  destroy() {
    FakeWatcher.open = FakeWatcher.open.filter((watcher) => watcher !== this);
  }
  /** The browser spends the watcher when the person goes back. */
  back() {
    this.destroy();
    this.onclose?.();
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeWatcher.open = [];
  vi.stubGlobal('CloseWatcher', FakeWatcher);
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('goes on catching «back» after a dialog that could not close', () => {
  const escape = vi.fn();
  document.addEventListener('keydown', escape);
  const view = render(<BackCloses />);
  FakeWatcher.open[0].back();
  vi.runAllTimers();
  expect(FakeWatcher.open).toHaveLength(1);
  FakeWatcher.open[0].back();
  expect(escape).toHaveBeenCalledTimes(2);

  view.unmount();
  vi.runAllTimers();
  expect(FakeWatcher.open).toHaveLength(0);
  document.removeEventListener('keydown', escape);
});
