import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';
import { apiErrorMessage } from '../../lib/coach/api';
import { useSendContactRequest } from '../../lib/coach/plan';
import { who } from '@/lib/coach/who';

const sentKey = (account: string) => `ascension:coach-access-requested:${account}`;

/** Coach mode is invite-only: whoever has no access yet asks for it here, and an admin grants it. */
export function CoachAccessRequest({ after }: { after?: React.ReactNode }) {
  const account = useAuth().user?.email ?? '';
  const [sent, setSent] = useState(
    () => !!account && localStorage.getItem(sentKey(account)) === '1',
  );
  const [message, setMessage] = useState('');
  const send = useSendContactRequest();
  const sending = useRef(false);

  if (sent)
    return (
      <div className="coach-access" role="status">
        <p className="coach-access-title">Solicitud enviada</p>
        <p className="coach-access-text">
          Te escribiremos al correo de tu cuenta en cuanto tengas acceso al modo entrenador.
        </p>
        {after}
      </div>
    );

  return (
    <div className="coach-access">
      <p className="coach-access-title">El modo entrenador está en prueba cerrada</p>
      <p className="coach-access-text">
        Lo estamos abriendo poco a poco. Cuéntanos a quién entrenas y te avisamos por correo cuando
        puedas probarlo.
      </p>
      <label className="coach-access-field">
        <span>¿A quién entrenas?</span>
        <textarea
          className="form-input"
          rows={3}
          maxLength={2000}
          placeholder={`Por ejemplo: 12 ${who.many} de fuerza, en persona y online`}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
      </label>
      <button
        type="button"
        className="btn btn-primary"
        disabled={send.isPending || !message.trim()}
        onClick={() => {
          // A double tap arrives before the button is drawn as off.
          if (sending.current) return;
          sending.current = true;
          send.mutate(
            { topic: 'COACH_ACCESS', message: message.trim() },
            {
              onSuccess: () => {
                if (account) localStorage.setItem(sentKey(account), '1');
                setSent(true);
              },
              onError: (error) =>
                toast.error(apiErrorMessage(error, 'No se pudo enviar la solicitud.')),
              onSettled: () => {
                sending.current = false;
              },
            },
          );
        }}
      >
        {send.isPending ? 'Enviando…' : 'Solicitar acceso'}
      </button>
      {after}
    </div>
  );
}
