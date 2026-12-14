import { useCallback, useEffect, useState } from 'react';

/** The nearest ancestor that scrolls, so the list grows before its end comes into view there. */
function scrollParent(node: Element | null): Element | null {
  for (let el = node?.parentElement; el; el = el.parentElement) {
    const { overflowY } = getComputedStyle(el);
    if (overflowY === 'auto' || overflowY === 'scroll') return el;
  }
  return null;
}

/**
 * Paints a long list in batches: the first `step` items, then `step` more each time the sentinel
 * placed after them gets close to the screen. A new list (a new filter, another tab) starts again
 * from the first batch, so typing in a search box only ever renders a screenful or two.
 */
export function useProgressiveList<T>(items: readonly T[], step = 40) {
  const [state, setState] = useState({ items, count: step });
  // A different list resets the count while rendering, without an extra paint of the old length.
  let count = state.count;
  if (state.items !== items) {
    count = step;
    setState({ items, count });
  }
  const hasMore = count < items.length;

  const [sentinel, setSentinel] = useState<Element | null>(null);
  useEffect(() => {
    if (!sentinel || !hasMore || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting))
          setState((s) => (s.items === items ? { items, count: s.count + step } : s));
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
