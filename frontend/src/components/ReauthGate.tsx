import { useSyncExternalStore } from 'react';
import { jwtDecode } from 'jwt-decode';
import toast from 'react-hot-toast';
import api, { setMemoryToken } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { signInWithPassword, signInWithPasskey } from '../auth/accountAccess';
import type { Reauth } from '../auth/reauth';
import { isReauthPending, settleReauth, subscribeReauth } from '../auth/reauthRequest';
import { apiErrorMessage } from '../lib/coach/api';
import { isPasskeyCancel, passkeysSupported } from '../utils/webauthn';
import ReauthDialog from './ReauthDialog';

const emailOf = (token: string) => {
  try {
    return jwtDecode<{ email?: string }>(token).email?.trim().toLowerCase() ?? null;
  } catch {
    return null;
  }
};

/** Asks to sign in again when the server wants a recent proof, and lets the waiting request go on. */
export function ReauthGate() {
  const open = useSyncExternalStore(subscribeReauth, isReauthPending, () => false);
  const { user, updateToken, logout } = useAuth();
  const account = user?.email?.trim().toLowerCase() ?? '';

  const accept = async (token: string): Promise<string | null> => {
    if (emailOf(token) !== account) {
      // The browser now holds the other account's cookie: going on would mix two accounts.
      settleReauth(false);
      toast.error('Esa es otra cuenta. Hemos cerrado la sesión para no mezclar los datos.');
      await logout();
      return null;
    }
    await updateToken(token);
    // The request that waits goes out right now, before React hands the token to the client.
    setMemoryToken(token);
    settleReauth(true);
    return null;
  };

  const confirm = async (proof: Reauth): Promise<string | null> => {
    try {
      if (proof.password) return await accept(await signInWithPassword(account, proof.password));
      const credential = proof.googleCredential ?? '';
      if (emailOf(credential) !== account) return `Elige la cuenta de Google de ${account}.`;
      const { data } = await api.post<{ token?: string }>('/auth/login', { token: credential });
      return data.token ? await accept(data.token) : 'Google no ha confirmado tu cuenta.';
    } catch (err) {
      return apiErrorMessage(err, 'No hemos podido confirmar tu identidad. Inténtalo de nuevo.');
    }
  };

  const withPasskey = async (): Promise<string | null> => {
    try {
      return await accept(await signInWithPasskey());
    } catch (err) {
      return isPasskeyCancel(err)
        ? ''
        : apiErrorMessage(err, 'No se ha podido usar la llave de acceso.');
    }
  };

  return (
    <ReauthDialog
      open={open}
      title="Confirma que eres tú"
      description="Es una acción delicada y hace rato que entraste. Confirma tu identidad y seguimos."
      confirmLabel="Confirmar"
      onConfirm={confirm}
      onPasskey={passkeysSupported() ? withPasskey : undefined}
      onClose={() => settleReauth(false)}
    />
  );
}
