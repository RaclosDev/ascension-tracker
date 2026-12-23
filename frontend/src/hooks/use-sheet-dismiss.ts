import { useEffect, useRef } from 'react';
import { useBackCloses } from './use-back-closes';

/** Escape, and «Atrás» on Android, close the sheet on top; the ones under it wait their turn. */
export function useSheetDismiss(onClose: () => void, enabled = true): void {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useBackCloses(enabled);
  useEffect(() => {
    if (!enabled) return;
    const key = (event: KeyboardEvent) => {
      // A menu, a list or a dialog over the sheet takes the key first.
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (document.querySelector('[role="alertdialog"], [role="listbox"], [data-menu]')) return;
      close.current();
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [enabled]);
}
