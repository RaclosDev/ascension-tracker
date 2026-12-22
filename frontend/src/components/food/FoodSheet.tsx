import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useRef, type FormEvent, type ReactNode } from 'react';
import { BackCloses } from '@/hooks/use-back-closes';
import '@/styles/food-sheet.css';

interface Props {
  title: string;
  /** Takes the place of the title in the header (the editable name of a recipe). */
  heading?: ReactNode;
  /** Icon buttons before the X. */
  actions?: ReactNode;
  /** The main button. */
  footer?: ReactNode;
  /** The whole screen on a phone, for what is written in; without it, as tall as its content. */
  full?: boolean;
  /** While saving it cannot be closed. */
  pending?: boolean;
  /** With it the sheet is a form, and touching outside does not throw away what was typed. */
  onSubmit?: (event: FormEvent) => void;
  /** Where the focus goes back to; by default, whatever opened it. */
  returnFocus?: () => HTMLElement | null;
  onClose: () => void;
  children: ReactNode;
}

/** Every sheet about food: the same header, X and main button. */
export function FoodSheet({
  title,
  heading,
  actions,
  footer,
  full = false,
  pending = false,
  onSubmit,
  returnFocus,
  onClose,
  children,
}: Props) {
  const opener = useRef<HTMLElement | null>(null);
  const content = useRef<HTMLDivElement>(null);
  const inside = (
    <>
      <header className="food-sheet-head">
        {heading ? (
          <>
            <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>
            {heading}
          </>
        ) : (
          <DialogPrimitive.Title className="food-sheet-title">{title}</DialogPrimitive.Title>
        )}
        {actions}
        <DialogPrimitive.Close
          type="button"
          className="workout-sheet-close"
          aria-label="Cerrar"
          disabled={pending}
        >
          <X size={22} aria-hidden="true" />
        </DialogPrimitive.Close>
      </header>
      <div className="food-sheet-body">{children}</div>
      {footer && <footer className="food-sheet-foot">{footer}</footer>}
    </>
  );
  return (
    <DialogPrimitive.Root open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="modal-backdrop food-sheet-overlay">
          <DialogPrimitive.Content
            ref={content}
            className="food-sheet"
            data-size={full ? 'full' : 'auto'}
            aria-describedby={undefined}
            tabIndex={-1}
            onOpenAutoFocus={(event) => {
              opener.current =
                document.activeElement instanceof HTMLElement ? document.activeElement : null;
              // An editable title would bring the keyboard up over the sheet just opened.
              if (!heading) return;
              event.preventDefault();
              content.current?.focus();
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              (returnFocus?.() ?? opener.current)?.focus();
            }}
            onInteractOutside={(event) => {
              if (onSubmit || pending) event.preventDefault();
            }}
          >
            <BackCloses />
            {onSubmit ? (
              <form className="food-sheet-form" noValidate onSubmit={onSubmit}>
                {inside}
              </form>
            ) : (
              inside
            )}
          </DialogPrimitive.Content>
        </DialogPrimitive.Overlay>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
