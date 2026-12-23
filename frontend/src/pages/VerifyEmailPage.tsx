import { useId, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import { verifyEmail } from '../auth/accountAccess';
import { apiErrorMessage } from '../lib/coach/api';
import AccessPage from '../components/landing/AccessPage';

/** Reads the token from the fragment, so it never reaches server logs or the Referer header. */
function tokenFromLocation(): string {
  return new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '';
}

/**
 * Page the verification email links to. It asks for the password of the account: whoever receives the
 * email of an account somebody else made with their address does not know it, and cannot validate it by
 * mistake.
 */
export default function VerifyEmailPage() {
  const queryClient = useQueryClient();
  const { login } = useAuth();
  const navigate = useNavigate();
  const ids = useId();
  const [token] = useState(tokenFromLocation);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!password || busy) return;
    setError('');
    setBusy(true);
    try {
      const session = await verifyEmail(token, password);
      // Drop the token from the address bar and history before entering the app.
      window.history.replaceState(null, '', window.location.pathname);
      await login(session);
      void queryClient.invalidateQueries({ queryKey: ['account', 'email'] });
      navigate('/', { replace: true });
    } catch (err) {
      setError(apiErrorMessage(err, 'No se ha podido verificar el email. Inténtalo de nuevo.'));
      setPassword('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AccessPage back="/login">
      <div className="fam-access">
        <h1 className="fam-access__title">Verificar email</h1>
        {!token ? (
          <>
            <p role="alert" className="fam-access__sub">
              El enlace no es válido o ha caducado. Entra en la app y pide otro desde el aviso.
            </p>
            <Link to="/" className="fam-access__btn fam-access__btn--primary">
              Ir a la aplicación
            </Link>
          </>
        ) : (
          <form onSubmit={submit} className="fam-access__form" noValidate>
            <p className="fam-access__sub">
              Escribe la contraseña con la que creaste la cuenta y entras directamente.
            </p>
            <label htmlFor={`${ids}-password`} className="fam-access__field">
              Contraseña
              <input
                id={`${ids}-password`}
                className="fam-access__input"
                type="password"
                autoComplete="current-password"
                required
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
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
              disabled={busy || !password}
            >
              {busy ? 'Comprobando…' : 'Verificar y entrar'}
            </button>
            <p className="fam-access__legal">
              <Link to="/login">¿No la recuerdas? Pide otra en «¿Has olvidado tu contraseña?»</Link>
            </p>
            <p className="fam-access__legal">
              Si no has creado tú esta cuenta, no hagas nada: sin la contraseña no se activa.
            </p>
          </form>
        )}
      </div>
    </AccessPage>
  );
}
