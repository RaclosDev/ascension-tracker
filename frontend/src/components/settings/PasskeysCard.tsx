import { SettingsSectionHeader } from './SettingsSectionHeader';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Fingerprint, Trash2 } from 'lucide-react';
import {
  addPasskeyOnThisDevice,
  deletePasskey,
  listPasskeys,
  type PasskeySummary,
} from '../../auth/accountAccess';
import { reauthMessage, type Reauth } from '../../auth/reauth';
import { apiErrorMessage } from '../../lib/coach/api';
import { confirmAction } from '../../lib/confirmation';
import { isDuplicatePasskey, isPasskeyCancel, passkeysSupported } from '../../utils/webauthn';
import { QueryErrorNotice } from '../QueryErrorNotice';
import ReauthDialog from '../ReauthDialog';
import { Button } from '../ui/button';

const PASSKEYS_KEY = ['passkeys'] as const;

// With the time: two keys of the same day from two phones alike are told apart by it.
const dateFormat = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeStyle: 'short' });
const moment = (value: string) => dateFormat.format(new Date(value));

const datesOf = ({ createdAt, lastUsedAt }: PasskeySummary) =>
  `Creada el ${moment(createdAt)} · ${lastUsedAt ? `usada el ${moment(lastUsedAt)}` : 'sin usar'}`;

/** Passkeys of the account: sign in with the fingerprint, face or PIN of each device. */
export function PasskeysCard() {
  const queryClient = useQueryClient();
  const passkeys = useQuery({ queryKey: PASSKEYS_KEY, queryFn: listPasskeys });
  const supported = passkeysSupported();
  const [confirming, setConfirming] = useState(false);

  const add = useMutation({
    mutationFn: (proof: Reauth) => addPasskeyOnThisDevice(proof),
    onSuccess: () => {
      toast.success('Llave de acceso guardada');
      void queryClient.invalidateQueries({ queryKey: PASSKEYS_KEY });
    },
  });

  /** Message to show in the confirmation dialog, or null when it is over (saved or cancelled). */
  const addWithProof = async (proof: Reauth): Promise<string | null> => {
    try {
      await add.mutateAsync(proof);
      return null;
    } catch (err) {
      const confirmation = reauthMessage(err);
      if (confirmation) return confirmation;
      if (isPasskeyCancel(err)) return null;
      return isDuplicatePasskey(err)
        ? 'Este dispositivo ya tiene una llave de esta cuenta.'
        : apiErrorMessage(err, 'No se ha podido guardar la llave de acceso.');
    }
  };

  const remove = useMutation({
    mutationFn: (id: number) => deletePasskey(id),
    onSuccess: () => {
      toast.success('Llave de acceso borrada');
      void queryClient.invalidateQueries({ queryKey: PASSKEYS_KEY });
    },
    onError: (err) => toast.error(apiErrorMessage(err, 'No se ha podido borrar la llave.')),
  });

  const askToRemove = async (passkey: PasskeySummary) => {
    const sure = await confirmAction({
      title: `¿Borrar la llave «${passkey.name}»?`,
      description: `${datesOf(passkey)}. Ya no podrás entrar con ella.`,
      confirmLabel: 'Borrar',
      destructive: true,
    });
    if (sure) remove.mutate(passkey.id);
  };

  return (
    <div className="card mb-4">
      <div className="mb-3">
        <SettingsSectionHeader title="Llaves de acceso" icon={Fingerprint} />
      </div>
      <p className="text-sm mb-3" style={{ color: 'var(--text-secondary)' }}>
        Entra con la huella o la cara, sin contraseña.
      </p>
      {(passkeys.isError || (passkeys.isPaused && !passkeys.data)) && (
        <QueryErrorNotice retry={passkeys.refetch} pending={passkeys.isFetching} />
      )}
      {passkeys.data && passkeys.data.length > 0 && (
        <ul className="flex flex-col gap-2 mb-3">
          {passkeys.data.map((passkey) => (
            <li key={passkey.id} className="flex items-center justify-between gap-3">
              <span>
                <span className="font-bold">{passkey.name}</span>
                <span className="block text-sm" style={{ color: 'var(--text-secondary)' }}>
                  {datesOf(passkey)}
                </span>
              </span>
              <Button
                type="button"
                variant="ghost"
                aria-label={`Borrar la llave ${passkey.name}, creada el ${moment(passkey.createdAt)}`}
                disabled={remove.isPending}
                onClick={() => void askToRemove(passkey)}
              >
                <Trash2 size={18} aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {supported ? (
        <button
          type="button"
          className="btn btn-secondary min-h-11"
          disabled={add.isPending}
          onClick={() => setConfirming(true)}
        >
          {add.isPending ? 'Esperando al dispositivo…' : 'Añadir en este dispositivo'}
        </button>
      ) : (
        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          Este navegador no admite llaves de acceso.
        </p>
      )}
      <ReauthDialog
        open={confirming}
        title="Confirma que eres tú"
        description="Así nadie más puede añadir una llave con tu sesión."
        confirmLabel="Añadir llave"
        onConfirm={addWithProof}
        onClose={() => setConfirming(false)}
      />
    </div>
  );
}
