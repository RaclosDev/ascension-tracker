import { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import {
  disablePushNotifications,
  enablePushNotifications,
  pushNotificationsPaused,
  resumePushNotifications,
} from '../../lib/workout/notifications';
import {
  NATIVE_PUSH_CHANGED,
  nativePushActive,
  nativeState,
  startNativePush,
} from '../../lib/android/nativePush';

type State = 'unsupported' | 'off' | 'on' | 'blocked' | 'checking' | 'error';

const currentState = (): State => {
  // Android app: the app shows the notifications and tells the web whether Android allows them.
  if (nativePushActive()) {
    const permission = nativeState();
    if (permission === 'no') return 'blocked';
    return permission === 'si' && !pushNotificationsPaused() ? 'checking' : 'off';
  }
  if (
    typeof window === 'undefined' ||
    !('Notification' in window) ||
    !('serviceWorker' in navigator)
  )
    return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  return Notification.permission === 'granted' && !pushNotificationsPaused() ? 'checking' : 'off';
};

export function PushToggle({ text, unsupportedText }: { text: string; unsupportedText?: string }) {
  const [state, setState] = useState<State>(currentState);
  const [busy, setBusy] = useState(false);
  const [disableError, setDisableError] = useState(false);

  useEffect(() => {
    let active = true;
    const check = () => {
      const next = currentState();
      setState(next);
      if (next !== 'checking') return;
      void enablePushNotifications()
        .then((registered) => {
          if (active) setState(registered ? 'on' : 'error');
        })
        .catch(() => {
          if (active) setState('error');
        });
    };
    if (currentState() === 'checking') check();
    // The app answers when the person comes back from the phone's settings.
    window.addEventListener(NATIVE_PUSH_CHANGED, check);
    return () => {
      active = false;
      window.removeEventListener(NATIVE_PUSH_CHANGED, check);
    };
  }, []);

  const native = nativePushActive();

  async function update() {
    if (busy) return;
    if (native && state !== 'on' && nativeState() !== 'si') {
      // Android's permission dialog (or the app's notification settings) is a native screen; the
      // app reopens this page with the new state.
      resumePushNotifications();
      startNativePush();
      return;
    }
    setBusy(true);
    setDisableError(false);
    try {
      if (state === 'on') {
        await disablePushNotifications();
        setState('off');
      } else {
        const registered = await enablePushNotifications();
        setState(registered ? 'on' : Notification.permission === 'denied' ? 'blocked' : 'error');
      }
    } catch {
      if (state === 'on') setDisableError(true);
      else setState('error');
    } finally {
      setBusy(false);
    }
  }

  if (state === 'unsupported') {
    return unsupportedText ? <p className="coach-description">{unsupportedText}</p> : null;
  }
  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span role="status" style={{ color: 'var(--text-secondary)' }}>
          {state === 'on' && 'Avisos activados en este dispositivo.'}
          {state === 'off' && text}
          {state === 'checking' && 'Comprobando avisos de este dispositivo…'}
          {state === 'error' &&
            'No se han podido activar los avisos. Comprueba la conexión y vuelve a intentarlo.'}
          {state === 'blocked' &&
            (native
              ? 'Los avisos de Ascension están desactivados en los ajustes del móvil.'
              : 'Los avisos están bloqueados. Actívalos en los ajustes del navegador y recarga esta página.')}
        </span>
        {native && state === 'blocked' && (
          <button
            type="button"
            className="btn btn-secondary inline-flex items-center gap-1.5 shrink-0"
            onClick={() => void update()}
          >
            <Bell size={16} aria-hidden />
            Abrir ajustes
          </button>
        )}
        {['off', 'on', 'error'].includes(state) && (
          <button
            type="button"
            className="btn btn-secondary inline-flex items-center gap-1.5 shrink-0"
            disabled={busy}
            onClick={() => void update()}
          >
            <Bell size={16} aria-hidden />
            {busy
              ? 'Guardando…'
              : state === 'on'
                ? 'Desactivar en este dispositivo'
                : state === 'error'
                  ? 'Reintentar activación'
                  : 'Activar avisos'}
          </button>
        )}
      </div>
      <p className="coach-description">
        Esta opción afecta a los avisos de seguimientos y descansos en este{' '}
        {native ? 'móvil' : 'navegador'}. Los demás dispositivos conservan sus avisos.
      </p>
      {disableError && (
        <p role="alert">No se han podido desactivar los avisos. Vuelve a intentarlo.</p>
      )}
    </div>
  );
}
