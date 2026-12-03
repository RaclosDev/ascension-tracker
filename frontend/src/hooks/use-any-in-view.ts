import { RefObject, useEffect, useState } from 'react';

/**
 * True while at least one element matching `selector` inside the container is on screen.
 * Matches added or removed later are followed as they come; `key` restarts the watch.
 * Without IntersectionObserver it reports false.
 */
export function useAnyInView(
  containerRef: RefObject<HTMLElement | null>,
  selector: string,
  key: string,
): boolean {
  const [anyInView, setAnyInView] = useState(true);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof IntersectionObserver === 'undefined') {
      setAnyInView(false);
      return;
    }

    const visible = new Set<Element>();
    const watched = new Set<Element>();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) visible.add(entry.target);
        else visible.delete(entry.target);
      }
      setAnyInView(visible.size > 0);
    });
    // Matches that arrive later (a card loaded on its own) are watched too, and gone ones dropped.
    const sync = () => {
      const now = new Set(container.querySelectorAll(selector));
      now.forEach((target) => {
        if (!watched.has(target)) {
          watched.add(target);
          observer.observe(target);
        }
      });
      let dropped = false;
      watched.forEach((target) => {
        if (!now.has(target)) {
          watched.delete(target);
          dropped = visible.delete(target) || dropped;
          observer.unobserve(target);
        }
      });
      if (watched.size === 0 || dropped) setAnyInView(visible.size > 0);
    };
    sync();
    const mutations = typeof MutationObserver === 'undefined' ? null : new MutationObserver(sync);
    mutations?.observe(container, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      mutations?.disconnect();
    };
  }, [containerRef, selector, key]);

  return anyInView;
}
