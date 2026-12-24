import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { LogIn } from 'lucide-react';
import { requestPasswordReset } from '../../auth/accountAccess';
import { useAuth } from '../../context/AuthContext';
import { apiErrorMessage } from '../../lib/coach/api';
import { confirmAction } from '../../lib/confirmation';
import { hasPendingWrites } from '../../lib/pendingWrites';
import { accountEmailQuery } from '../../lib/queries';
import { hasPendingWorkouts } from '../../lib/workout/outbox';
import { SettingsSectionHeader } from './SettingsSectionHeader';

/** The email of the account, its password and its open sessions. */
export function SettingsAccessCard() {
  const { user, logoutEverywhere } = useAuth();
  const { data: account } = useQuery(accountEmailQuery);
  const [busy, setBusy] = useState(false);
  const [linkSent, setLinkSent] = useState(false);
  if (!user) return null;

  const run = async (action: () => Promise<void>, failed: string) => {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      toast.error(
        navigator.onLine
          ? apiErrorMessage(err, failed)
          : 'Sin conexión. Inténtalo cuando vuelva la red.',
      );
    } finally {
      setBusy(false);
    }
  };

  const changePassword = async () => {
    const sure = await confirmAction({
      title: '¿Cambiar la contraseña?',
      description: `Te mandamos un enlace a ${user.email}. Al usarlo se cierran todas las sesiones y se quitan las llaves de acceso.`,
      confirmLabel: 'Enviar enlace',
    });
    if (!sure) return;
    await run(async () => {
      await requestPasswordReset(user.email);
      setLinkSent(true);
      toast.success('Enlace enviado. Mira tu correo.');
    }, 'No se ha podido enviar el enlace.');
  };

  const closeAll = async () => {
    const waiting = hasPendingWrites() || hasPendingWorkouts();
    const sure = await confirmAction({
      title: '¿Cerrar todas las sesiones?',
      description: `Se cierra en todos los dispositivos, incluido este.${
        waiting ? ' Lo que falta por enviar saldrá cuando vuelvas a entrar aquí.' : ''
      }`,
      confirmLabel: 'Cerrar en todos',
      destructive: true,
    });
    if (sure) await run(logoutEverywhere, 'No se han podido cerrar las sesiones. Sigues dentro.');
  };

  return (
    <div className="card mb-4">
      <div className="mb-3">
        <SettingsSectionHeader title="Acceso" icon={LogIn} />
      </div>
      <p className="mb-3 font-bold break-words">{user.email}</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        {account?.hasPassword && (
          <button
            type="button"
            className="btn btn-secondary min-h-11"
            disabled={busy || linkSent}
            onClick={() => void changePassword()}
          >
            {linkSent ? 'Enlace enviado' : 'Cambiar contraseña'}
          </button>
        )}
        <button
          type="button"
          className="btn btn-secondary min-h-11"
          disabled={busy}
          onClick={() => void closeAll()}
        >
          Cerrar en todos los dispositivos
        </button>
      </div>
    </div>
  );
}
