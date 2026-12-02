import { useEffect, useRef } from 'react';

const FOCUSABLE =
  'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

/**
 * What a floating sheet owes the keyboard: focus goes into it when it opens, Tab stays inside,
 * Escape and a click elsewhere close it, and focus returns to the control that opened it.
 */
export function useSheetFocus<T extends HTMLElement>(onClose: () => void) {
  const sheet = useRef<T>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    const node = sheet.current;
    if (!node) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const items = () =>
      [...node.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
    (items()[0] ?? node).focus({ preventScroll: true });
    // A sheet laid in the page (narrow screens) can open below the fold: bring it whole into view.
    node.scrollIntoView?.({ block: 'nearest' });

    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        close.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const list = items();
      if (!list.length) return;
      const first = list[0];
      const last = list[list.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    const away = (event: PointerEvent) => {
      const target = event.target as Node;
      // The opener toggles the sheet itself; a date sheet or a menu of a field lives outside it.
      if (node.contains(target) || opener?.contains(target)) return;
      if (target instanceof Element && target.closest('[role="dialog"], [role="listbox"]')) return;
      close.current();
    };
    node.addEventListener('keydown', key);
    document.addEventListener('pointerdown', away);
    return () => {
      node.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', away);
      // Only when focus would otherwise be lost: a click elsewhere keeps what it focused.
      if (
        opener?.isConnected &&
        (node.contains(document.activeElement) || document.activeElement === document.body)
      )
        opener.focus({ preventScroll: true });
    };
  }, []);

  return sheet;
}
