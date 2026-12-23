import toast, { type Toast } from 'react-hot-toast';
import { getWorkoutAccount } from './workout/accountIdentity';

/** What is said on its own about what waits for a network: it does not cover a notice with a button. */
export const PENDING_NOTICE = 'offline-write';

const withAction = (notice: string, label: string, action: () => void) => {
  // A notice may outlast the session: what it offers is only for the account it was shown to.
  const account = getWorkoutAccount();
  const act = () => {
    if (account === getWorkoutAccount()) action();
  };
  return (t: Toast) => (
    <span className="flex items-center gap-3">
      <span>{notice}</span>
      <button
        type="button"
        className="undo-notice"
        onClick={() => {
          toast.dismiss(t.id);
          act();
        }}
      >
        {label}
      </button>
    </span>
  );
};

/** Says what was just done and offers what follows from it; it goes away on its own. */
export const offerNotice = (notice: string, label: string, action: () => void): string =>
  toast.success(withAction(notice, label, action), { duration: 8000 });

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
