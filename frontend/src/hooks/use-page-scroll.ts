import { useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { pageScroller, scrollPageToTop } from '../lib/pageScroll';

/** Cuánto se espera a que la pantalla vuelva a tener la altura que tenía. */
const RESTORE_MS = 2000;

/**
 * Una pantalla nueva empieza arriba; al volver atrás, se queda donde estaba. Al volver, los datos
 * pueden tardar un momento: se reintenta mientras la página crece, salvo que la persona ya la mueva.
 */
export function usePageScroll(): void {
  const { key, pathname, search } = useLocation();
  const type = useNavigationType();
  const positions = useRef(new Map<string, number>());
  const currentKey = useRef(key);
  // En Ajustes cada apartado (?section=) es una pantalla; en el resto, la búsqueda son filtros.
  const screen = pathname === '/settings' ? pathname + search : pathname;
  const lastScreen = useRef<string | null>(null);

  useEffect(() => {
    const remember = () => positions.current.set(currentKey.current, pageScroller().scrollTop);
    // `scroll` no burbujea: se escucha en captura.
    document.addEventListener('scroll', remember, { capture: true, passive: true });
    return () => document.removeEventListener('scroll', remember, { capture: true });
  }, []);

  useLayoutEffect(() => {
    currentKey.current = key;
    const changed = lastScreen.current !== screen;
    lastScreen.current = screen;
    if (!changed) return;
    const target = type === 'POP' ? (positions.current.get(key) ?? 0) : 0;
    scrollPageToTop();
    if (target === 0) return;

    let frame = 0;
    const deadline = performance.now() + RESTORE_MS;
    const stop = () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointerdown', stop, true);
      window.removeEventListener('wheel', stop, true);
    };
    const restore = () => {
      const scroller = pageScroller();
      scroller.scrollTop = target;
      if (Math.abs(scroller.scrollTop - target) <= 1 || performance.now() > deadline) stop();
      else frame = requestAnimationFrame(restore);
    };
    window.addEventListener('pointerdown', stop, true);
    window.addEventListener('wheel', stop, { capture: true, passive: true });
    restore();
    return stop;
  }, [key, screen, type]);
}
