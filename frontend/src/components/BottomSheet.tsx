import { BackCloses } from '@/hooks/use-back-closes';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import React, { useState, useEffect, useRef, ReactNode } from 'react';
import { haptics } from '@/lib/haptics';

interface BottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  /** «menu»: a small floating panel over the bottom bar instead of a full-width sheet. */
  variant?: 'sheet' | 'menu';
}

export default function BottomSheet({
  isOpen,
  onClose,
  title,
  children,
  variant = 'sheet',
}: BottomSheetProps) {
  const menu = variant === 'menu';
  const [translateY, setTranslateY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const startYRef = useRef(0);
  const currentYRef = useRef(0);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      haptics.medium();
    } else {
      setTranslateY(0);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    startYRef.current = e.touches[0].clientY;
    currentYRef.current = startYRef.current;
    setIsDragging(true);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    const currentY = e.touches[0].clientY;
    currentYRef.current = currentY;
    const diff = currentY - startYRef.current;
    // Solo permitimos arrastrar hacia abajo
    if (diff > 0) {
      setTranslateY(diff);
    }
  };

  const handleTouchEnd = () => {
    setIsDragging(false);
    const diff = currentYRef.current - startYRef.current;
    if (diff > 80) {
      haptics.light();
      onClose();
    } else {
      setTranslateY(0);
    }
  };

  return (
    <DialogPrimitive.Root
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className={`bottom-sheet-overlay${menu ? ' is-menu' : ''}`}>
          <DialogPrimitive.Content
            className={`bottom-sheet-content${menu ? ' is-menu' : ''}`}
            aria-describedby={undefined}
            onOpenAutoFocus={() => {
              returnFocusRef.current =
                document.activeElement instanceof HTMLElement ? document.activeElement : null;
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              returnFocusRef.current?.focus();
            }}
            onEscapeKeyDown={() => haptics.light()}
            onClick={(e) => e.stopPropagation()}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            style={{
              transform: `translateY(${translateY}px)`,
              transition: isDragging ? 'none' : 'transform 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          >
            <BackCloses />
            {!menu && <div className="bottom-sheet-drag-handle" />}
            <DialogPrimitive.Title className={title ? 'bottom-sheet-title' : 'sr-only'}>
              {title || 'Panel de opciones'}
            </DialogPrimitive.Title>
            {children}
          </DialogPrimitive.Content>
        </DialogPrimitive.Overlay>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
