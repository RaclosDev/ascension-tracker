import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  Link2,
  MoreVertical,
  PencilLine,
  SlidersHorizontal,
  Trash2,
  Unlink2,
} from 'lucide-react';
import { useBackCloses } from '@/hooks/use-back-closes';
import { haptics } from '@/lib/haptics';
import { MENU_GAP, menuPlace, type MenuPlace } from '@/lib/menuPlace';

/** Nothing covers the menu down here: air, and the home bar of the phone. */
const FOOT_ROOM = 24;

interface Props {
  index: number;
  total: number;
  onMove: (delta: -1 | 1) => void;
  onRemove: () => void;
  onSwap?: () => void;
  onNote?: () => void;
  noteLabel?: string;
  /** Grip or machine, when the card does not already show its own variant button. */
  onVariant?: () => void;
  variantOpen?: boolean;
  /** Turns with the exercise after it, or undoing them. */
  superset?: readonly ('join' | 'split')[];
  onSuperset?: (action: 'join' | 'split') => void;
}

export function ExerciseActionsMenu({
  index,
  total,
  onMove,
  onRemove,
  onSwap,
  onNote,
  noteLabel = 'Añadir nota',
  onVariant,
  variantOpen,
  superset,
  onSuperset,
}: Props) {
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [place, setPlace] = useState<MenuPlace | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const close = () => {
    setRect(null);
    buttonRef.current?.focus();
  };

  useBackCloses(!!rect);
  useLayoutEffect(() => {
    setPlace(
      rect && menuRef.current ? menuPlace(rect, menuRef.current.offsetHeight, FOOT_ROOM) : null,
    );
  }, [rect]);
  useEffect(() => {
    if (!rect) return;
    menuRef.current?.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus();
    const outside = (event: MouseEvent) => {
      if (
        !menuRef.current?.contains(event.target as Node) &&
        !buttonRef.current?.contains(event.target as Node)
      )
        setRect(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setRect(null);
        buttonRef.current?.focus();
      }
    };
    const reposition = () => setRect(null);
    // A note that loses the cursor scrolls inside itself: the button has not moved.
    const scrolled = (event: Event) => {
      if ((event.target as Node).contains(buttonRef.current)) setRect(null);
    };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', escape);
    window.addEventListener('scroll', scrolled, true);
    window.addEventListener('resize', reposition);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('scroll', scrolled, true);
      window.removeEventListener('resize', reposition);
    };
  }, [rect]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label="Opciones del ejercicio"
        aria-expanded={!!rect}
        aria-controls={rect ? menuId : undefined}
        className="exercise-card-action-btn"
        title="Opciones del ejercicio"
        onClick={(event) => {
          event.stopPropagation();
          haptics.light();
          setRect(rect ? null : (buttonRef.current?.getBoundingClientRect() ?? null));
        }}
      >
        <MoreVertical size={18} />
      </button>
      {rect &&
        createPortal(
          <div
            id={menuId}
            ref={menuRef}
            data-menu
            role="group"
            aria-label="Opciones del ejercicio"
            className="exercise-card-menu-dropdown fade-in"
            style={{
              position: 'fixed',
              ...(place?.up
                ? { bottom: window.innerHeight - rect.top + MENU_GAP, top: 'auto' }
                : { top: rect.bottom + MENU_GAP }),
              ...(place?.maxHeight && { maxHeight: place.maxHeight, overflowY: 'auto' }),
              right: Math.max(12, window.innerWidth - rect.right),
              zIndex: 9999,
            }}
            onClick={(event) => event.stopPropagation()}
          >
            {onSwap && (
              <button
                type="button"
                className="exercise-card-menu-item"
                onClick={() => {
                  close();
                  onSwap();
                }}
              >
                <ArrowLeftRight size={16} />
                <span>Cambiar ejercicio</span>
              </button>
            )}
            {onNote && (
              <button
                type="button"
                className="exercise-card-menu-item"
                onClick={() => {
                  setRect(null);
                  onNote();
                }}
              >
                <PencilLine size={16} />
                <span>{noteLabel}</span>
              </button>
            )}
            <button
              type="button"
              disabled={index === 0}
              aria-label="Subir"
              className="exercise-card-menu-item"
              onClick={() => {
                haptics.light();
                onMove(-1);
                close();
              }}
            >
              <ChevronUp size={16} />
              <span>Mover arriba</span>
            </button>
            <button
              type="button"
              disabled={index === total - 1}
              aria-label="Bajar"
              className="exercise-card-menu-item"
              onClick={() => {
                haptics.light();
                onMove(1);
                close();
              }}
            >
              <ChevronDown size={16} />
              <span>Mover abajo</span>
            </button>
            {superset?.map((action) => (
              <button
                key={action}
                type="button"
                className="exercise-card-menu-item"
                onClick={() => {
                  haptics.light();
                  onSuperset?.(action);
                  close();
                }}
              >
                {action === 'join' ? <Link2 size={16} /> : <Unlink2 size={16} />}
                <span>
                  {action === 'join' ? 'Superserie con el siguiente' : 'Separar superserie'}
                </span>
              </button>
            ))}
            {onVariant && (
              <button
                type="button"
                className="exercise-card-menu-item"
                onClick={() => {
                  close();
                  onVariant();
                }}
              >
                <SlidersHorizontal size={16} />
                <span>{variantOpen ? 'Ocultar agarre o máquina' : 'Agarre o máquina'}</span>
              </button>
            )}
            <button
              type="button"
              aria-label="Quitar ejercicio"
              className="exercise-card-menu-item danger"
              onClick={() => {
                close();
                onRemove();
              }}
            >
              <Trash2 size={16} />
              <span>Quitar ejercicio</span>
            </button>
          </div>,
          document.body,
        )}
    </>
  );
}
