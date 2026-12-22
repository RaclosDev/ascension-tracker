import React, { useState, useRef, useEffect } from 'react';
import { Trash2, Edit3 } from 'lucide-react';
import { haptics } from '@/lib/haptics';

interface SwipeableRowProps {
  children: React.ReactNode;
  onDelete: () => void;
  onEdit: () => void;
}

export function SwipeableRow({ children, onDelete, onEdit }: SwipeableRowProps) {
  const [offsetX, setOffsetX] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [hasFocus, setHasFocus] = useState(false);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const isDragging = useRef(false);
  const dragOffset = useRef(0);
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;

    const handleTouchStart = (e: TouchEvent) => {
      touchStart.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
      };
      isDragging.current = false;
      dragOffset.current = 0;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (!touchStart.current) return;
      const dx = e.touches[0].clientX - touchStart.current.x;
      const dy = e.touches[0].clientY - touchStart.current.y;

      if (!isDragging.current) {
        if (Math.abs(dx) > 15 && Math.abs(dx) > Math.abs(dy) * 1.5) {
          isDragging.current = true;
        } else if (Math.abs(dy) > 10) {
          touchStart.current = null;
          return;
        } else {
          return;
        }
      }

      if (isDragging.current) {
        // Block the browser's horizontal scroll and swipe-back gesture.
        if (e.cancelable) {
          e.preventDefault();
        }
        const clamped = Math.max(-85, Math.min(85, dx));
        dragOffset.current = clamped;
        setOffsetX(clamped);
      }
    };

    const resetGesture = () => {
      touchStart.current = null;
      isDragging.current = false;
      dragOffset.current = 0;
      setOffsetX(0);
    };
    const handleTouchEnd = () => {
      const completed = touchStart.current !== null && isDragging.current;
      const finalOffset = dragOffset.current;
      resetGesture();
      if (!completed) return;
      if (finalOffset < -60) {
        haptics.warning();
        onDelete();
      } else if (finalOffset > 60) {
        haptics.light();
        onEdit();
      }
    };

    // touchmove must be non-passive so preventDefault() takes effect.
    el.addEventListener('touchstart', handleTouchStart, { passive: true });
    el.addEventListener('touchmove', handleTouchMove, { passive: false });
    el.addEventListener('touchend', handleTouchEnd, { passive: true });
    el.addEventListener('touchcancel', resetGesture, { passive: true });

    return () => {
      el.removeEventListener('touchstart', handleTouchStart);
      el.removeEventListener('touchmove', handleTouchMove);
      el.removeEventListener('touchend', handleTouchEnd);
      el.removeEventListener('touchcancel', resetGesture);
    };
  }, [onDelete, onEdit]);

  const closeSwipe = () => {
    setOffsetX(0);
  };

  return (
    <div
      role="group"
      aria-label="Acciones del registro"
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- focusing the row shows its actions
      tabIndex={0}
      onFocusCapture={() => setHasFocus(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setHasFocus(false);
      }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      style={{
        position: 'relative',
        overflow: 'hidden',
        borderRadius: '12px',
        background: 'var(--bg-primary)',
        touchAction: 'pan-y',
      }}
    >
      {/* Edit button behind (left side) */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          bottom: 0,
          width: '80px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-start',
          paddingLeft: '20px',
          background: 'var(--accent-primary)',
          borderRadius: '12px 0 0 12px',
          opacity: offsetX > 15 ? 1 : 0,
          cursor: 'pointer',
          transition: 'opacity 0.15s ease',
        }}
      >
        <Edit3 size={18} color="var(--accent-text)" />
      </div>

      {/* Delete button behind (right side) */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: 0,
          right: 0,
          bottom: 0,
          width: '80px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-end',
          paddingRight: '20px',
          background: 'var(--color-danger)',
          borderRadius: '0 12px 12px 0',
          opacity: offsetX < -15 ? 1 : 0,
          cursor: 'pointer',
          transition: 'opacity 0.15s ease',
        }}
      >
        <Trash2 size={18} color="var(--danger-text)" />
      </div>

      <div
        ref={contentRef}
        onClick={offsetX !== 0 ? closeSwipe : undefined}
        style={{
          transform: `translateX(${offsetX}px)`,
          transition: offsetX === 0 ? 'transform 0.2s ease' : 'none',
          background: 'var(--bg-primary)',
          position: 'relative',
          zIndex: 1,
          height: '100%',
          touchAction: 'pan-y',
        }}
      >
        {children}

        {/* Available to keyboard users as soon as the row receives focus. */}
        <div
          className="desktop-swipe-actions"
          style={{
            position: 'absolute',
            right: '0.5rem',
            top: '50%',
            transform: 'translateY(-50%)',
            display: (isHovered || hasFocus) && offsetX === 0 ? 'flex' : 'none',
            gap: '0.2rem',
            background: 'var(--bg-primary)',
            padding: '0.2rem',
            borderRadius: '8px',
            boxShadow: '0 2px 5px rgba(0,0,0,0.1)',
          }}
        >
          <button
            type="button"
            className="icon-btn edit-btn min-w-11 min-h-11"
            onClick={(e) => {
              e.stopPropagation();
              onEdit();
            }}
            title="Editar"
          >
            <Edit3 size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="icon-btn delete-btn min-w-11 min-h-11"
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            title="Eliminar"
          >
            <Trash2 size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
