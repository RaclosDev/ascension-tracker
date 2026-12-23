import toast from 'react-hot-toast';

/** Says what was just done and offers to take it back for a few seconds. */
export function undoNotice(
  notice: string,
  undo: () => Promise<unknown>,
  label = 'Deshacer',
): string {
  return toast.success(
    (t) => (
      <span className="flex items-center gap-3">
        <span>{notice}</span>
        <button
          type="button"
          className="undo-notice"
          onClick={() => {
            toast.dismiss(t.id);
            void undo().catch(() => toast.error('No se ha podido deshacer'));
          }}
        >
          {label}
        </button>
      </span>
    ),
    { duration: 5000 },
  );
}
