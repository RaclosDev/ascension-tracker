import { useEffect, useRef } from 'react';
import { useBackCloses } from './use-back-closes';

/**
 * Escape, and «Atrás» on Android, close the sheet on top; the ones under it wait their turn. The keyboard
 * goes into the sheet and back to what opened it: it was left on the page behind.
 */
export function useSheetDismiss(onClose: () => void, enabled = true): void {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useBackCloses(enabled);
  /** Kept while another sheet is over this one: what opened it is still where to go back to. */
  const opener = useRef<Element | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const sheet = [...document.querySelectorAll<HTMLElement>('.workout-sheet[role="dialog"]')].at(
      -1,
    );
    if (sheet && !sheet.contains(document.activeElement)) {
      opener.current ??= document.activeElement;
      sheet.tabIndex = -1;
      sheet.focus({ preventScroll: true });
    }
    return () => {
      const lost = !document.activeElement || document.activeElement === document.body;
      const back = opener.current;
      if (lost && back instanceof HTMLElement && back.isConnected)
        back.focus({ preventScroll: true });
    };
  }, [enabled]);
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
