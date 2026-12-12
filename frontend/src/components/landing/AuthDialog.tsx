import { useEffect, useRef, type ReactNode } from 'react';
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

  return (
    // A click on the backdrop is a mouse or finger shortcut; with the keyboard, Esc (onCancel) or
    // the close button.
    <dialog
      ref={ref}
      className="landing portada auth-dialog"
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
      <div className="auth-dialog__body fam portada">
        <button type="button" className="auth-dialog__close" aria-label="Cerrar" onClick={onClose}>
          <X size={20} aria-hidden="true" />
        </button>
        {children}
      </div>
    </dialog>
  );
}
