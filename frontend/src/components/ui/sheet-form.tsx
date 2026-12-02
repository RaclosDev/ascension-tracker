import type { FormHTMLAttributes } from 'react';
import { useSheetFocus } from '../../hooks/use-sheet-focus';

/** A form that floats over the page: it takes focus when it opens and gives it back when it closes. */
export function SheetForm({
  onClose,
  children,
  ...rest
}: FormHTMLAttributes<HTMLFormElement> & { onClose: () => void }) {
  const sheet = useSheetFocus<HTMLFormElement>(onClose);
  return (
    <form ref={sheet} tabIndex={-1} {...rest}>
      {children}
    </form>
  );
}
