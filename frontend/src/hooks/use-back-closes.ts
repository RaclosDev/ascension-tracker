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
    let watcher: CloseWatcherLike | null = null;
    let rearm: number | undefined;
    const watch = () => {
      try {
        watcher = new Watcher();
      } catch {
        return; // El navegador limita cuántos se crean sin un toque de por medio.
      }
      watcher.onclose = () => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        // Cada uno sirve una vez. Si el diálogo no se ha cerrado (está guardando), hace falta otro:
        // sin él, el siguiente «Atrás» salía de la pantalla de debajo.
        rearm = window.setTimeout(watch, 0);
      };
    };
    watch();
    return () => {
      window.clearTimeout(rearm);
      if (!watcher) return;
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
