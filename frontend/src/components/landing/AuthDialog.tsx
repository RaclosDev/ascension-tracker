import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import './access.css';

interface AuthDialogProps {
  children: ReactNode;
  onClose: () => void;
  labelledBy: string;
}

/**
 * The access window over the public page: a native dialog (it traps focus, Esc closes it), a veiled
 * backdrop and the page still underneath while it is open.
 */
export default function AuthDialog({ children, onClose, labelledBy }: AuthDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open && typeof dialog.showModal === 'function') dialog.showModal();
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      root.style.overflow = previous;
    };
  }, []);

  // Closed before it leaves the page, the browser gives the focus back to what opened it.
  useLayoutEffect(() => {
    const dialog = ref.current;
    return () => dialog?.close?.();
  }, []);

  return (
    // A click on the backdrop is a mouse or finger shortcut; with the keyboard, Esc (onCancel) or
    // the close button.
    <dialog
      ref={ref}
      className="landing portada fam-access-dialog"
      aria-labelledby={labelledBy}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // A click outside the card lands on the <dialog> itself (the veiled backdrop): it closes.
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {/* The shared window (family.css, «Acceso único»): close button, card and, under it, the demo. */}
      <div className="fam-access-dialog__body fam portada">
        <button type="button" className="fam-access__close" aria-label="Cerrar" onClick={onClose}>
          <X size={20} aria-hidden="true" />
        </button>
        {children}
        <a href="/demo" className="fam-access__btn fam-access-demo">
          Probar la demo sin registrarte
        </a>
      </div>
    </dialog>
  );
}
