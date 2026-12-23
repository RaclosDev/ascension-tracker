import { useCallback, useEffect, useRef } from 'react';
import toast from 'react-hot-toast';

/** Confirms something was removed and gives a few seconds to put it back. */
export function undoToast(message: string, onUndo: () => void) {
  return toast.success(
    (t) => (
      <span className="flex items-center gap-3">
        <span>{message}</span>
        <button
          type="button"
          className="text-sm font-bold underline"
          onClick={() => {
            toast.dismiss(t.id);
            onUndo();
          }}
        >
          Deshacer
        </button>
      </span>
    ),
    { duration: 8000 },
  );
}

/** The same, gone with the screen it is about and while it is being saved: undoing no longer reached that. */
export function useUndoToast(saving = false) {
  const shown = useRef<string[]>([]);
  useEffect(
    () => () => {
      for (const id of shown.current) toast.dismiss(id);
      shown.current = [];
    },
    [],
  );
  useEffect(() => {
    if (!saving) return;
    for (const id of shown.current) toast.dismiss(id);
    shown.current = [];
  }, [saving]);
  return useCallback((message: string, onUndo: () => void) => {
    shown.current.push(undoToast(message, onUndo));
  }, []);
}
