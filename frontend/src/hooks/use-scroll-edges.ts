import { RefObject, useEffect } from 'react';

/**
 * Marks a sideways-scrolling row with `data-more-start` / `data-more-end` while there is more of it
 * off either edge, so the CSS can fade that edge: a cut tab then reads as «there is more», not as
 * a broken layout. The marks follow scrolling and resizing.
 */
export function useScrollEdges(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const row = ref.current;
    if (!row) return;
    const mark = () => {
      const end = row.scrollWidth - row.clientWidth;
      row.toggleAttribute('data-more-start', row.scrollLeft > 2);
      row.toggleAttribute('data-more-end', row.scrollLeft < end - 2);
    };
    mark();
    row.addEventListener('scroll', mark, { passive: true });
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(mark);
    resize?.observe(row);
    return () => {
      row.removeEventListener('scroll', mark);
      resize?.disconnect();
    };
  }, [ref]);
}
