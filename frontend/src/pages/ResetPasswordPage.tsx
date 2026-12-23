import { useId, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { apiErrorMessage } from '../lib/coach/api';
import { resetPassword } from '../auth/accountAccess';
import AccessPage from '../components/landing/AccessPage';
import { RECOVER_STATE } from '../components/landing/authOverlay';

/** Reads the token from the fragment, so it never reaches server logs or the Referer header. */
function tokenFromLocation(): string {
  return new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '';
}

/** Page the reset email links to: choose a new password and sign in with it. */
export default function ResetPasswordPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const ids = useId();
  const [token] = useState(tokenFromLocation);
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [expired, setExpired] = useState(!token);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (password !== repeat) {
      setError('Las contraseñas no coinciden.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const session = await resetPassword(token, password);
      // Drop the token from the address bar and history before entering the app.
      window.history.replaceState(null, '', window.location.pathname);
      await login(session);
      navigate('/', { replace: true });
    } catch (err) {
      const message = apiErrorMessage(err, 'No se ha podido cambiar la contraseña.');
      // A 400 also comes for a password it does not take: only a dead link needs another one.
      if (message.startsWith('El enlace no es válido')) setExpired(true);
      setError(message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AccessPage back="/login">
      <div className="fam-access">
        <h1 className="fam-access__title">Nueva contraseña</h1>
        {expired ? (
          <>
            <p role="alert" className="fam-access__sub">
              El enlace no es válido o ha caducado.
            </p>
            <Link
              to="/login"
              state={{ [RECOVER_STATE]: true }}
              className="fam-access__btn fam-access__btn--primary"
            >
              Pedir otro enlace
            </Link>
          </>
        ) : (
          <form onSubmit={submit} className="fam-access__form" noValidate>
            <p className="fam-access__sub">
              Al cambiarla se cierran las demás sesiones y se borran tus llaves de acceso.
            </p>
            <label htmlFor={`${ids}-new`} className="fam-access__field">
              Contraseña nueva
              <input
                id={`${ids}-new`}
                className="fam-access__input"
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            <label htmlFor={`${ids}-repeat`} className="fam-access__field">
              Repítela
              <input
                id={`${ids}-repeat`}
                className="fam-access__input"
                type="password"
                autoComplete="new-password"
                required
                value={repeat}
                onChange={(e) => setRepeat(e.target.value)}
              />
            </label>
            {error && (
              <p role="alert" className="fam-access__error">
                {error}
              </p>
            )}
            <button
              type="submit"
              className="fam-access__btn fam-access__btn--primary"
              disabled={busy || !password || !repeat}
            >
              {busy ? 'Guardando…' : 'Guardar y entrar'}
            </button>
          </form>
        )}
      </div>
    </AccessPage>
  );
}
