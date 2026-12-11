import { useId, useState, type ReactNode } from 'react';

/**
 * Secondary detail behind a text link that says what it does: «Ver preparación» / «Ocultar
 * preparación». For short supporting text, where a disclosure triangle would be noise.
 */
export function Reveal({
  show,
  hide,
  className,
  children,
}: {
  show: string;
  hide: string;
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={className}>
      <button
        type="button"
        className="reveal-link"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? hide : show}
      </button>
      {open && (
        <div id={id} className="reveal-body">
          {children}
        </div>
      )}
    </div>
  );
}
