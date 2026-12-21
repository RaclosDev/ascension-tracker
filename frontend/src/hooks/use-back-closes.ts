import { useEffect } from 'react';

interface CloseWatcherLike {
  onclose: (() => void) | null;
  destroy: () => void;
}

/**
 * En Android, «Atrás» cierra la hoja o el diálogo abierto en vez de salir de la pantalla de debajo.
 * CloseWatcher recoge ese gesto y aquí se traduce a Escape, que es como ya se cierran todos: así
 * también se respeta el diálogo que no deja cerrarse mientras guarda. Solo en táctil: con teclado,
 * Escape ya llega por sí mismo y cerraría dos.
 */
export function useBackCloses(open = true): void {
  useEffect(() => {
    const Watcher = (window as { CloseWatcher?: new () => CloseWatcherLike }).CloseWatcher;
    if (!open || !Watcher || !window.matchMedia?.('(pointer: coarse)').matches) return;
    let watcher: CloseWatcherLike;
    try {
      watcher = new Watcher();
    } catch {
      return; // El navegador limita cuántos se crean sin un toque de por medio.
    }
    watcher.onclose = () =>
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    return () => {
      watcher.onclose = null;
      watcher.destroy();
    };
  }, [open]);
}

/** El mismo gesto para lo que se monta al abrirse. */
export function BackCloses(): null {
  useBackCloses();
  return null;
}
