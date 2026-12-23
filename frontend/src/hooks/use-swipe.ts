import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type TouchEvent,
} from 'react';

/** Dragged past this it stays open; short of it, it goes back. */
const OPENS_AT = 40;
const OPEN_PX = 72;

/**
 * A row pulled to the left to uncover the button behind it. `holder` is the box with both, the
 * row first. The row is moved straight on its style, so following the finger renders nothing: React only
 * hears where it ended. With `off` there is nothing behind it, and it goes back to its place.
 */
export function useSwipe(off = false) {
  const [swiped, setSwiped] = useState(false);
  const holder = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const dragging = useRef(false);
  /** Letting go of the mouse clicks on the row, and that click is not for closing it. */
  const letGo = useRef(false);

  const place = useCallback((px: number, held: boolean) => {
    const box = holder.current;
    if (!box) return;
    (box.firstElementChild as HTMLElement).style.transform = `translateX(${px}px)`;
    box.toggleAttribute('data-dragging', held);
    box.toggleAttribute('data-uncovered', px <= -OPENS_AT);
  }, []);
  const settle = useCallback(
    (open: boolean) => {
      start.current = null;
      dragging.current = false;
      place(open ? -OPEN_PX : 0, false);
      setSwiped(open);
    },
    [place],
  );

  if (off && swiped) setSwiped(false);
  useEffect(() => {
    if (off) place(0, false);
  }, [off, place]);

  const handlers = useMemo(() => {
    const down = ({ clientX: x, clientY: y }: { clientX: number; clientY: number }) => {
      if (dragging.current) return; // A second finger.
      start.current = { x, y };
      letGo.current = false;
    };
    const move = ({ clientX, clientY }: { clientX: number; clientY: number }) => {
      if (!start.current) return;
      const dx = clientX - start.current.x;
      const dy = clientY - start.current.y;
      if (!dragging.current) {
        if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) start.current = null;
        if (!start.current || Math.abs(dx) <= 10) return;
        dragging.current = true;
      }
      place(Math.max(-OPEN_PX - 10, Math.min(0, dx)), true);
    };
    const up = ({ clientX }: { clientX: number }) => {
      if (start.current && dragging.current) {
        letGo.current = true;
        settle(clientX - start.current.x < -OPENS_AT);
      }
      start.current = null;
    };
    const cancel = () => {
      if (dragging.current) settle(false);
      start.current = null;
    };
    return {
      onTouchStart: (e: TouchEvent) => down(e.touches[0]),
      onTouchMove: (e: TouchEvent) => move(e.touches[0]),
      onTouchEnd: (e: TouchEvent) => up(e.changedTouches[0]),
      onTouchCancel: cancel,
      onMouseDown: (e: MouseEvent) => {
        const on = e.target as HTMLElement | null;
        if (e.button === 0 && !on?.closest('input, button, select, textarea, a')) down(e);
      },
      onMouseMove: move,
      onMouseUp: up,
      onMouseLeave: up,
      onClick: () => {
        if (!letGo.current) settle(false);
        letGo.current = false;
      },
    };
  }, [place, settle]);

  return { holder, swiped, handlers };
}
