import { useEffect, useRef, useState } from 'react';
import { scrollParent } from './useProgressiveList';

/**
 * Calls `onNear` when the element with the returned ref comes within 600 px of the screen. While
 * `ready` is false nothing is asked for; each time it turns true it looks again, for an end still in view.
 */
export function useNearEnd(ready: boolean, onNear: () => void) {
  const [end, setEnd] = useState<Element | null>(null);
  const near = useRef(onNear);
  useEffect(() => {
    near.current = onNear;
  });
  useEffect(() => {
    if (!end || !ready || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) near.current();
      },
      { root: scrollParent(end), rootMargin: '600px 0px' },
    );
    observer.observe(end);
    return () => observer.disconnect();
  }, [end, ready]);
  return setEnd;
}
