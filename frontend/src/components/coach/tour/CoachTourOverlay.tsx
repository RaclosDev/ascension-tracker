import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Check, ChevronLeft, ChevronRight, List, MousePointerClick, X } from 'lucide-react';
import type { CoachTourStep } from './steps';
import { placeCard, stepIsTask, type TourRect } from './engine';

export type TourPhase = 'opening' | 'ready' | 'already' | 'done' | 'error';

export interface TourOverlayHandle {
  /** Moves the highlight and the card. Called every frame the page moves: it never re-renders. */
  layout: (hole: TourRect | null, spot: TourRect | null, keep: TourRect[]) => void;
}

interface Props {
  steps: CoachTourStep[];
  index: number;
  phase: TourPhase;
  go: (index: number) => void;
  close: (completed?: boolean) => void;
  retry: () => void;
  /** Does the step's task for the coach, so nobody gets stuck on one. */
  auto: () => void;
  /** How much of a box of the screen is taken by things to read or press, from 0 to 1. */
  busy: (box: TourRect) => number;
  /** Scrolls the app under the pointer: the dimmed area does not swallow the wheel. */
  scroll: (x: number, y: number, delta: number) => void;
}

const SHADE = ['top', 'right', 'bottom', 'left'] as const;

const CoachTourOverlay = forwardRef<TourOverlayHandle, Props>(function CoachTourOverlay(
  { steps, index, phase, go, close, retry, auto, scroll, busy },
  ref,
) {
  const step = steps[index];
  const task = stepIsTask(step);
  const last = index === steps.length - 1;
  const card = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const cover = useRef<HTMLDivElement>(null);
  const shades = useRef<(HTMLDivElement | null)[]>([]);
  const heading = useRef<HTMLHeadingElement>(null);
  const size = useRef({ width: 356, height: 300 });
  const current = useRef<{ hole: TourRect | null; spot: TourRect | null; keep: TourRect[] }>({
    hole: null,
    spot: null,
    keep: [],
  });
  const dragged = useRef({ x: 0, y: 0 });
  const probe = useRef(busy);
  useEffect(() => {
    probe.current = busy;
  });
  // The card stays where it was put while what it points at only shifts a little.
  const placed = useRef<{
    key: string;
    hole: TourRect | null;
    spot: { left: number; top: number };
  } | null>(null);
  const [menu, setMenu] = useState(false);

  const apply = useCallback(() => {
    const { hole, spot, keep } = current.current;
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    const box = (element: HTMLElement | null, rect: TourRect) => {
      if (!element) return;
      element.style.transform = `translate3d(${rect.left}px, ${rect.top}px, 0)`;
      element.style.width = `${Math.max(0, rect.width)}px`;
      element.style.height = `${Math.max(0, rect.height)}px`;
    };
    const none = { left: 0, top: 0, width: 0, height: 0 };
    if (hole) {
      const holeRight = hole.left + hole.width;
      const holeBottom = hole.top + hole.height;
      box(shades.current[0], { left: 0, top: 0, width: viewport.width, height: hole.top });
      box(shades.current[1], {
        left: holeRight,
        top: hole.top,
        width: viewport.width - holeRight,
        height: hole.height,
      });
      box(shades.current[2], {
        left: 0,
        top: holeBottom,
        width: viewport.width,
        height: viewport.height - holeBottom,
      });
      box(shades.current[3], { left: 0, top: hole.top, width: hole.left, height: hole.height });
      box(ring.current, spot ?? hole);
      box(cover.current, hole);
    } else {
      box(shades.current[0], { left: 0, top: 0, ...viewport });
      for (const side of [1, 2, 3]) box(shades.current[side], none);
      box(cover.current, none);
    }
    if (ring.current) ring.current.style.opacity = hole ? '1' : '0';
    if (card.current) {
      const key = `${size.current.width}x${size.current.height}/${viewport.width}x${viewport.height}`;
      const last = placed.current;
      const near =
        last?.key === key &&
        (last.hole && hole
          ? (['left', 'top', 'width', 'height'] as const).every(
              (side) => Math.abs(last.hole![side] - hole[side]) < 24,
            )
          : last.hole === hole);
      if (!near)
        placed.current = {
          key,
          hole,
          spot: placeCard(hole, size.current, viewport, keep, probe.current),
        };
      const at = placed.current!.spot;
      const left = Math.max(
        8,
        Math.min(at.left + dragged.current.x, viewport.width - size.current.width - 8),
      );
      const top = Math.max(
        8,
        Math.min(at.top + dragged.current.y, viewport.height - size.current.height - 8),
      );
      card.current.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
    }
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      layout(hole, spot, keep) {
        current.current = { hole, spot, keep };
        apply();
      },
    }),
    [apply],
  );

  // A new step glides into place; after that the highlight sticks to the page without easing.
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    dragged.current = { x: 0, y: 0 };
    placed.current = null;
    setMenu(false);
    const element = root.current;
    if (!element) return;
    element.dataset.moving = '';
    const timer = window.setTimeout(() => delete element.dataset.moving, 320);
    return () => window.clearTimeout(timer);
  }, [index]);
  useLayoutEffect(() => {
    const element = card.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      size.current = { width: element.offsetWidth, height: element.offsetHeight };
      apply();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [apply]);
  useEffect(() => {
    const resize = () => apply();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [apply]);
  // Reading with the keyboard stays in the card; someone typing in the app is left alone.
  useEffect(() => {
    if (card.current?.contains(document.activeElement))
      heading.current?.focus({ preventScroll: true });
  }, [index]);

  const drag = (event: ReactPointerEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('button')) return;
    const origin = { x: event.clientX - dragged.current.x, y: event.clientY - dragged.current.y };
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    // A card in the hand follows it at once, even if it was still gliding to its place.
    delete root.current?.dataset.moving;
    const move = (moved: PointerEvent) => {
      dragged.current = { x: moved.clientX - origin.x, y: moved.clientY - origin.y };
      apply();
    };
    const stop = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', stop);
      handle.removeEventListener('pointercancel', stop);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', stop);
    handle.addEventListener('pointercancel', stop);
  };

  const chapters = steps
    .map((item, position) => ({ item, position }))
    .filter(({ item, position }) => position === 0 || steps[position - 1].chapter !== item.chapter);
  const chapter = chapters.filter(({ position }) => position <= index).at(-1) ?? chapters[0];
  const chapterEnd = chapters[chapters.indexOf(chapter) + 1]?.position ?? steps.length;
  const waiting = task && phase === 'ready';
  const next = () => (last ? close(true) : go(index + 1));

  return (
    <div
      ref={root}
      className="coach-tour-overlay"
      data-phase={phase}
      onWheel={(event) => {
        if (!card.current?.contains(event.target as Node))
          scroll(event.clientX, event.clientY, event.deltaY);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          if (menu) setMenu(false);
          else close();
        }
        const tag = (event.target as HTMLElement).tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        if (event.key === 'ArrowRight' && !waiting && phase !== 'opening') {
          event.preventDefault();
          next();
        }
        if (event.key === 'ArrowLeft' && index > 0) {
          event.preventDefault();
          go(index - 1);
        }
      }}
    >
      {SHADE.map((side, position) => (
        <div
          key={side}
          ref={(element) => {
            shades.current[position] = element;
          }}
          className="coach-tour-shade"
        />
      ))}
      {/* While a step only explains, what it points at is looked at, not used. */}
      <div ref={cover} className="coach-tour-cover" hidden={task && phase !== 'opening'} />
      <div ref={ring} className="coach-tour-ring" data-task={waiting ? '' : undefined} />
      <div
        ref={card}
        className="coach-tour-card"
        role="dialog"
        aria-labelledby="coach-tour-title"
        aria-describedby="coach-tour-body"
      >
        <header
          className="coach-tour-head"
          onPointerDown={drag}
          title="Arrastra para mover la guía"
        >
          <div className="coach-tour-progress" aria-hidden="true">
            {chapters.map(({ item, position }, order) => {
              const end = chapters[order + 1]?.position ?? steps.length;
              const done = Math.max(0, Math.min(1, (index + 1 - position) / (end - position)));
              return (
                <span key={item.id} title={item.chapter}>
                  <i style={{ transform: `scaleX(${done})` }} />
                </span>
              );
            })}
          </div>
          <div className="coach-tour-meta">
            <p className="coach-tour-eyebrow">
              <b>{chapter.item.chapter}</b> · {index - chapter.position + 1} de{' '}
              {chapterEnd - chapter.position}
              <span className="sr-only">
                , paso {index + 1} de {steps.length} del tour
              </span>
            </p>
            <button
              type="button"
              className="coach-tour-icon"
              aria-label="Capítulos del tour"
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
            >
              <List size={18} aria-hidden />
            </button>
            <button
              type="button"
              className="coach-tour-icon"
              aria-label="Cerrar tour"
              onClick={() => close()}
            >
              <X size={18} aria-hidden />
            </button>
          </div>
        </header>
        {menu ? (
          <nav className="coach-tour-chapters-menu" aria-label="Capítulos del tour">
            {chapters.map(({ item, position }, order) => (
              <button
                key={item.id}
                type="button"
                aria-current={item.chapter === chapter.item.chapter ? 'step' : undefined}
                onClick={() => go(position)}
              >
                <span>{order + 1}</span>
                {item.chapter}
                <small>{(chapters[order + 1]?.position ?? steps.length) - position} pasos</small>
              </button>
            ))}
          </nav>
        ) : (
          <div className="coach-tour-content">
            <h1 id="coach-tour-title" ref={heading} tabIndex={-1}>
              {step.title}
            </h1>
            <div id="coach-tour-body">
              <p>{step.body}</p>
              {step.points && (
                <ul className="coach-tour-points">
                  {step.points.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
              )}
            </div>
            {task && step.task && (
              <p
                className="coach-tour-task"
                data-done={phase === 'done' || phase === 'already' ? '' : undefined}
              >
                {phase === 'done' || phase === 'already' ? (
                  <Check size={18} aria-hidden />
                ) : (
                  <MousePointerClick size={18} aria-hidden />
                )}
                <span>
                  {phase === 'done'
                    ? '¡Hecho!'
                    : phase === 'already'
                      ? 'Ya lo tienes hecho.'
                      : step.task}
                </span>
              </p>
            )}
            {phase === 'opening' && (
              <p role="status" className="coach-tour-status">
                Abriendo la pantalla…
              </p>
            )}
            {phase === 'error' && (
              <div role="alert" className="coach-tour-status">
                <p>No hemos podido preparar este paso.</p>
                <button type="button" className="btn btn-secondary btn-sm" onClick={retry}>
                  Reintentar
                </button>
              </div>
            )}
          </div>
        )}
        <footer className="coach-tour-foot">
          <button
            type="button"
            className="coach-tour-back"
            disabled={index === 0}
            onClick={() => go(index - 1)}
          >
            <ChevronLeft size={16} aria-hidden /> Anterior
          </button>
          <span className="coach-tour-count" aria-hidden="true">
            {index + 1}/{steps.length}
          </span>
          {waiting ? (
            <button type="button" className="coach-tour-skip" onClick={auto}>
              Hazlo por mí
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-sm coach-tour-next"
              disabled={phase === 'opening' || phase === 'done'}
              onClick={phase === 'error' ? () => go(Math.min(index + 1, steps.length - 1)) : next}
            >
              {last ? 'Terminar tour' : phase === 'error' ? 'Saltar paso' : 'Siguiente'}
              {!last && <ChevronRight size={16} aria-hidden />}
            </button>
          )}
        </footer>
      </div>
    </div>
  );
});

export default CoachTourOverlay;
