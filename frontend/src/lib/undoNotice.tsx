import toast, { type Toast } from 'react-hot-toast';

const withAction = (notice: string, label: string, action: () => void) => (t: Toast) => (
  <span className="flex items-center gap-3">
    <span>{notice}</span>
    <button
      type="button"
      className="undo-notice"
      onClick={() => {
        toast.dismiss(t.id);
        action();
      }}
    >
      {label}
    </button>
  </span>
);

/** Says what was just done and offers what follows from it; it goes away on its own. */
export const offerNotice = (
  notice: string,
  label: string,
  action: () => void,
  /** One more of the same takes the place of the last. */
  id?: string,
): string => toast.success(withAction(notice, label, action), { duration: 8000, id });

/** Says what was just done and offers to take it back for a few seconds. */
export function undoNotice(
  notice: string,
  undo: () => Promise<unknown>,
  label = 'Deshacer',
): string {
  const action = () => void undo().catch(() => toast.error('No se ha podido deshacer'));
  return toast.success(withAction(notice, label, action), { duration: 5000 });
}

/** Says what could not be done and offers to try it again. */
export const retryNotice = (notice: string, retry: () => void): string =>
  toast.error(withAction(notice, 'Reintentar', retry), { duration: 10_000 });
