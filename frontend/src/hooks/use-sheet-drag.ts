import { useCallback, useEffect, useRef } from 'react';
import { haptics } from '../lib/haptics';

/** Past this distance, or thrown faster than this, the sheet goes. A brush is not a throw. */
const CLOSE_PX = 80;
const THROW_PX = 30;
const CLOSE_PX_PER_MS = 0.5;
const SETTLE_MS = 200;

/** Whether something under the finger still has content above to scroll to. */
function scrolledInside(from: Element | null, sheet: HTMLElement) {
  for (let el = from; el && sheet.contains(el); el = el.parentElement)
    if (el.scrollTop > 0) return true;
  return false;
}

/**
 * A sheet pulled down with the finger, to be given to it as `ref`. It follows by style alone, with no
 * render in between, and leaves the gesture to the list inside until that one is at its top.
 */
export function useSheetDrag(close: () => void) {
  const onClose = useRef(close);
  useEffect(() => {
    onClose.current = close;
  });
  return useCallback((sheet: HTMLElement | null) => {
    if (!sheet) return;
    let start: { x: number; y: number } | null = null;
    let last = { y: 0, at: 0, speed: 0 };
    let pulled = 0;
    let settling: ReturnType<typeof setTimeout> | undefined;

    const rest = () => {
      settling = undefined;
      sheet.style.transition = sheet.style.transform = '';
    };
    const settle = (to: string, then: () => void) => {
      const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      sheet.style.transition = still ? 'none' : `transform ${SETTLE_MS}ms ease-out`;
      sheet.style.transform = to;
      settling = setTimeout(then, still ? 0 : SETTLE_MS);
    };
    const down = (e: TouchEvent) => {
      const target = e.target as Element | null;
      const placed = getComputedStyle(sheet).transform; // opening, or a centred dialog on wide screens
      if (settling || e.touches.length > 1 || (placed && placed !== 'none')) return;
      if (target?.closest('input, textarea, select') || scrolledInside(target, sheet)) return;
      const { clientX: x, clientY: y } = e.touches[0];
      start = { x, y };
      last = { y, at: e.timeStamp, speed: 0 };
      pulled = 0;
    };
    const move = (e: TouchEvent) => {
      if (!start) return;
      const { clientX, clientY } = e.touches[0];
      const dy = clientY - start.y;
      if (!pulled) {
        if (Math.abs(dy) < 6 && Math.abs(clientX - start.x) < 6) return;
        if (dy <= 0 || dy < Math.abs(clientX - start.x)) {
          start = null;
          return;
        }
      }
      if (e.cancelable) e.preventDefault();
      const ms = e.timeStamp - last.at;
      if (ms > 0) last = { y: clientY, at: e.timeStamp, speed: (clientY - last.y) / ms };
      pulled = Math.max(1, dy);
      sheet.style.transition = 'none';
      sheet.style.transform = `translateY(${Math.max(0, dy)}px)`;
    };
    const up = (e: TouchEvent) => {
      if (!start || !pulled) {
        start = null;
        return;
      }
      start = null;
      // Held still before letting go: that is not a throw.
      const speed = e.timeStamp - last.at > 80 ? 0 : last.speed;
      const goes =
        e.type === 'touchend' &&
        (pulled > CLOSE_PX || (pulled > THROW_PX && speed > CLOSE_PX_PER_MS));
      if (!goes) settle('translateY(0)', rest);
      else {
        haptics.light();
        settle('translateY(100%)', () => {
          onClose.current();
          // Out of sight until it is gone; back only if whoever opened it kept it.
          settling = setTimeout(rest, SETTLE_MS);
        });
      }
    };
    sheet.addEventListener('touchstart', down, { passive: true });
    sheet.addEventListener('touchmove', move, { passive: false });
    sheet.addEventListener('touchend', up);
    sheet.addEventListener('touchcancel', up);
    return () => {
      clearTimeout(settling);
      sheet.removeEventListener('touchstart', down);
      sheet.removeEventListener('touchmove', move);
      sheet.removeEventListener('touchend', up);
      sheet.removeEventListener('touchcancel', up);
    };
  }, []);
}
