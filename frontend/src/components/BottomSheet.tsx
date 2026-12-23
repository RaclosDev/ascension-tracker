import { BackCloses } from '@/hooks/use-back-closes';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { useEffect, useRef, type ReactNode } from 'react';
import { useSheetDrag } from '@/hooks/use-sheet-drag';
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
  const returnFocusRef = useRef<HTMLElement | null>(null);

  const sheet = useSheetDrag(onClose);

  useEffect(() => {
    if (isOpen) haptics.medium();
  }, [isOpen]);

  if (!isOpen) return null;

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
            ref={sheet}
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
