import { act, render, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useProgressiveList } from './useProgressiveList';

type Callback = (entries: { isIntersecting: boolean }[]) => void;
let fire: Callback | null = null;

beforeEach(() => {
  fire = null;
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(cb: Callback) {
        fire = cb;
      }
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

const items = Array.from({ length: 100 }, (_, i) => i);

function List({ list }: { list: number[] }) {
  const { visible, hasMore, sentinelRef } = useProgressiveList(list, 40);
  return (
    <ul>
      {visible.map((n) => (
        <li key={n}>{n}</li>
      ))}
      {hasMore && <li ref={sentinelRef} data-testid="more" />}
    </ul>
  );
}

describe('useProgressiveList', () => {
  it('paints the first batch and grows when the sentinel comes near', () => {
    const { container } = render(<List list={items} />);
    expect(container.querySelectorAll('li:not([data-testid])')).toHaveLength(40);
    act(() => fire?.([{ isIntersecting: true }]));
    expect(container.querySelectorAll('li:not([data-testid])')).toHaveLength(80);
    act(() => fire?.([{ isIntersecting: true }]));
    expect(container.querySelectorAll('li:not([data-testid])')).toHaveLength(100);
    expect(container.querySelector('[data-testid="more"]')).toBeNull();
  });

  it('starts again from the first batch with a new list', () => {
    const { container, rerender } = render(<List list={items} />);
    act(() => fire?.([{ isIntersecting: true }]));
    expect(container.querySelectorAll('li:not([data-testid])')).toHaveLength(80);
    rerender(<List list={items.slice(1)} />);
    expect(container.querySelectorAll('li:not([data-testid])')).toHaveLength(40);
  });

  // Production crash (React #301): a caller that builds the array again on every render, as a list
  // filtered from `data = []` does while its query is loading, sent the hook into a render loop.
  it('survives a list rebuilt on every render and still grows', () => {
    function Rebuilt() {
      const { visible, hasMore, sentinelRef } = useProgressiveList(
        items.map((n) => n),
        40,
      );
      return (
        <ul>
          {visible.map((n) => (
            <li key={n}>{n}</li>
          ))}
          {hasMore && <li ref={sentinelRef} data-testid="more" />}
        </ul>
      );
    }
    const { container, rerender } = render(<Rebuilt />);
    expect(container.querySelectorAll('li:not([data-testid])')).toHaveLength(40);
    act(() => fire?.([{ isIntersecting: true }]));
    expect(container.querySelectorAll('li:not([data-testid])')).toHaveLength(80);
    rerender(<Rebuilt />);
    expect(container.querySelectorAll('li:not([data-testid])')).toHaveLength(80);
  });

  it('returns a short list whole', () => {
    const short = [1, 2, 3];
    const { result } = renderHook(() => useProgressiveList(short, 40));
    expect(result.current.visible).toBe(short);
    expect(result.current.hasMore).toBe(false);
  });
});
