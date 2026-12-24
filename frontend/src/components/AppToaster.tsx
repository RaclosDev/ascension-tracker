import { useLocation } from 'react-router-dom';
import { useLayoutEffect, useRef } from 'react';
import toast, {
  ToastBar,
  Toaster,
  useToasterStore,
  type Toast,
  type ToastType,
} from 'react-hot-toast';
import { CircleAlert, CircleCheck, Info, LoaderCircle, type LucideIcon } from 'lucide-react';
import { pendingNow } from '../lib/pendingWrites';
import { PENDING_NOTICE } from '../lib/undoNotice';
import './app-toaster.css';

const ICONS: Record<ToastType, LucideIcon> = {
  success: CircleCheck,
  error: CircleAlert,
  loading: LoaderCircle,
  blank: Info,
  custom: Info,
};

/** Dialogs sit at 99999: what failed in one was said behind it. */
const OVER_DIALOGS = 100_000;

/**
 * Floating notices, the same as in the other apps of the family: a flat card with a hairline
 * border and a soft shadow, and the icon in the colour of its type.
 */
export default function AppToaster() {
  // On the coach's desk the top holds the week bar and the save buttons: notices go to the foot, clear of the buttons at the end of each row.
  const wide = !!window.matchMedia?.('(min-width: 1024px)').matches;
  // The same notice again replaces the one on screen instead of stacking under it; on a phone the
  // newest takes the place of any other, or two in a row covered the tabs. Except what is said on its
  // own about what waits for a network: with «Deshacer» in sight, it comes after it.
  const { toasts } = useToasterStore();
  const held = useRef<Toast | null>(null);
  useLayoutEffect(() => {
    // The ones with a button are the only ones drawn by a function.
    const button = wide
      ? undefined
      : toasts.find((t) => t.visible && typeof t.message === 'function');
    if (!button && held.current) {
      const { id, type, message } = held.current;
      held.current = null;
      // Sent or taken back in the meantime, there is nothing to say.
      if (type === 'success') toast.success(message as string, { id });
      else if (pendingNow().length) toast(message as string, { id });
    }
    const seen = new Set<string>();
    for (const t of toasts) {
      if (!t.visible) continue;
      if (
        button &&
        t.id === PENDING_NOTICE &&
        t.type !== 'error' &&
        t.createdAt >= button.createdAt
      ) {
        held.current = t;
        toast.remove(t.id);
        continue;
      }
      const key = !wide ? 'one' : typeof t.message === 'string' ? `${t.type}:${t.message}` : t.id;
      if (seen.has(key)) toast.dismiss(t.id);
      seen.add(key);
    }
  }, [toasts, wide]);
  const desk = useLocation().pathname.startsWith('/entrenador') && wide;
  return (
    <Toaster
      position={desk ? 'bottom-center' : 'top-center'}
      gutter={8}
      containerStyle={
        desk
          ? { zIndex: OVER_DIALOGS, bottom: 24 }
          : wide
            ? { zIndex: OVER_DIALOGS, top: 70, left: 12, right: 12 }
            : // On a phone, over the wordmark: the only strip without tabs, buttons or the navigation.
              {
                zIndex: OVER_DIALOGS,
                top: 'calc(env(safe-area-inset-top, 0px) + 6px)',
                left: 'var(--toast-left, 12px)',
                right: 'var(--toast-right, 12px)',
              }
      }
      toastOptions={{
        duration: wide ? 3000 : 2200,
        className: 'app-toast',
        // ToastBar pone sus estilos en línea: solo así se sustituyen.
        style: {
          background: 'var(--toast-bg)',
          color: 'var(--toast-ink)',
          border: '1px solid var(--toast-rule)',
          borderRadius: '12px',
          padding: '12px 16px',
          maxWidth: 'min(400px, 100%)',
          boxShadow: 'var(--toast-shadow)',
          fontSize: '14px',
          fontWeight: 500,
          lineHeight: 1.45,
        },
      }}
    >
      {(t) => (
        <ToastBar toast={t}>
          {({ message }) => {
            const Icon = ICONS[t.type];
            return (
              <>
                <span className={`app-toast-icon is-${t.type}`} aria-hidden="true">
                  {typeof t.icon === 'string' ? t.icon : <Icon size={18} strokeWidth={2} />}
                </span>
                {message}
              </>
            );
          }}
        </ToastBar>
      )}
    </Toaster>
  );
}
