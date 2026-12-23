import { useCallback, useEffect, useState } from 'react';

/** The nearest ancestor that scrolls, so the list grows before its end comes into view there. */
export function scrollParent(node: Element | null): Element | null {
  for (let el = node?.parentElement; el; el = el.parentElement) {
    const { overflowY } = getComputedStyle(el);
    if (overflowY === 'auto' || overflowY === 'scroll') return el;
  }
  return null;
}

/** Same items in the same order: a list rebuilt with the same content is not a new list. */
function sameItems<T>(a: readonly T[], b: readonly T[]) {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/**
 * Paints a long list in batches: the first `step` items, then `step` more each time the sentinel
 * placed after them gets close to the screen. A new list (a new filter, another tab) starts again
 * from the first batch, so typing in a search box only ever renders a screenful or two.
 *
 * The count is derived during render and only ever stored from the observer or `showAll`: setting
 * state while rendering looped forever (React #301) when the caller rebuilt the array every render,
 * as a list filtered from `data = []` does while its query loads.
 */
export function useProgressiveList<T>(items: readonly T[], step = 40) {
  const [state, setState] = useState<{ items: readonly T[]; count: number }>({
    items,
    count: step,
  });
  // A different list starts again from the first batch, without an extra paint of the old length.
  const count = sameItems(state.items, items) ? state.count : step;
  const hasMore = count < items.length;

  const [sentinel, setSentinel] = useState<Element | null>(null);
  useEffect(() => {
    if (!sentinel || !hasMore || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting))
          setState((s) => ({ items, count: (sameItems(s.items, items) ? s.count : step) + step }));
      },
      { root: scrollParent(sentinel), rootMargin: '600px 0px' },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
    // `count` re-arms the observer after each batch, in case the sentinel is still in view.
  }, [sentinel, hasMore, items, step, count]);

  const showAll = useCallback(() => setState({ items, count: items.length }), [items]);

  return {
    visible: hasMore ? items.slice(0, count) : items,
    hasMore,
    /** Ref for an empty element right after the painted items. */
    sentinelRef: setSentinel,
    showAll,
  };
}
