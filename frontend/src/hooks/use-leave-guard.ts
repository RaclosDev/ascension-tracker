import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { confirmAction } from '../lib/confirmation';

/** Whether going there loses something typed and not saved; null when nothing is at stake. */
let loses: ((to: URL) => boolean) | null = null;
/** Forgets the draft of what is left unsaved on purpose. */
let forget: (() => void) | undefined;

/** The same question wherever something typed would be lost. */
export const confirmLeave = () =>
  confirmAction({
    title: '¿Salir sin guardar?',
    description: 'Los cambios se pierden.',
    confirmLabel: 'Salir',
    destructive: true,
  });

/** Goes there, asking first when it would lose something typed and not saved. */
export function leaveTo(path: string, go: () => void): void {
  if (!loses?.(new URL(path, window.location.origin))) return go();
  const discard = forget;
  void confirmLeave().then((leave) => {
    if (!leave) return;
    discard?.();
    go();
  });
}

/** Asks before a link or the navigation takes the user away from something not saved. */
export function useLeaveGuard(
  dirty: boolean,
  sameScreen: (to: URL) => boolean,
  onDiscard?: () => void,
): void {
  const navigate = useNavigate();
  const discard = useRef(onDiscard);
  useEffect(() => {
    discard.current = onDiscard;
  });
  useEffect(() => {
    if (!dirty) return;
    const check = (to: URL) => !sameScreen(to);
    loses = check;
    forget = () => discard.current?.();
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
      const link = (event.target as Element | null)?.closest?.('a[href]');
      if (!(link instanceof HTMLAnchorElement) || link.target === '_blank') return;
      const to = new URL(link.href);
      if (to.origin !== window.location.origin || sameScreen(to)) return;
      event.preventDefault();
      event.stopPropagation();
      const path = to.pathname + to.search + to.hash;
      leaveTo(path, () => void navigate(path));
    };
    const onUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    document.addEventListener('click', onClick, true);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      if (loses === check) loses = null;
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [dirty, sameScreen, navigate]);
}
