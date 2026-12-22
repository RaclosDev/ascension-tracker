import { useId, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

/**
 * Secondary detail behind a text link that says what it does: «Ver preparación» / «Ocultar
 * preparación». For short supporting text, where a disclosure triangle would be noise.
 */
export function Reveal({
  show,
  hide = show,
  row = false,
  className,
  children,
}: {
  show: string;
  hide?: string;
  /** A line of a list of links, with its arrow, instead of a loose link. */
  row?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={className}>
      <button
        type="button"
        className={row ? 'settings-coach-row' : 'reveal-link'}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? hide : show}
        {row && <ChevronDown size={18} aria-hidden="true" />}
      </button>
      {open && (
        <div id={id} className="reveal-body">
          {children}
        </div>
      )}
    </div>
  );
}
