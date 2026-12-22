import { useEffect, useRef, type SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';
import { pageScroller } from '@/lib/pageScroll';

interface Props {
  label: string;
  negative: number[];
  positive: number[];
  onAdjust: (delta: number) => void;
  onInteract: () => void;
}

/** Quick steps for the box being filled in. On a phone they sit on the keyboard, so no set moves. */
export function SetAdjustmentBar({ label, negative, positive, onAdjust, onInteract }: Props) {
  const docked = !window.matchMedia?.('(min-width: 768px)').matches;
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const bar = root.current;
    if (!docked || !bar) return;
    const view = window.visualViewport;
    const place = () => {
      const keyboard = view ? window.innerHeight - view.height - view.offsetTop : 0;
      bar.style.bottom = `${Math.max(0, keyboard)}px`;
    };
    /** The box being filled in stays above the bar. */
    const settle = () => {
      place();
      const box = document.activeElement?.getBoundingClientRect();
      const hidden = box ? box.bottom + 12 - bar.getBoundingClientRect().top : 0;
      if (hidden > 0) pageScroller().scrollTop += hidden;
    };
    settle();
    view?.addEventListener('resize', settle);
    view?.addEventListener('scroll', place);
    return () => {
      view?.removeEventListener('resize', settle);
      view?.removeEventListener('scroll', place);
    };
  }, [docked]);

  const keepInputFocus = (event: SyntheticEvent) => {
    event.preventDefault();
    onInteract();
  };
  const renderButtons = (values: number[], increase: boolean) =>
    values.map((delta) => (
      <button
        key={delta}
        type="button"
        onMouseDown={keepInputFocus}
        onTouchStart={keepInputFocus}
        onClick={(event) => {
          keepInputFocus(event);
          onAdjust(delta);
        }}
        className={increase ? 'set-adjust-up' : undefined}
      >
        {increase ? '+' : ''}
        {String(delta).replace('.', ',')}
      </button>
    ));
  const bar = (
    <div
      ref={root}
      onMouseDown={keepInputFocus}
      onTouchStart={keepInputFocus}
      className="set-adjust"
      data-docked={docked || undefined}
      role="group"
      aria-label={`Ajustar ${label}`}
    >
      {renderButtons(negative, false)}
      {renderButtons(positive, true)}
    </div>
  );
  return docked ? createPortal(bar, document.body) : bar;
}
