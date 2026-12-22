import { useId, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import { verifyEmail } from '../auth/accountAccess';
import { apiErrorMessage } from '../lib/coach/api';
import '../components/landing/landing.css';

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
    <div className="landing fam">
      <main className="mx-auto flex max-w-sm flex-col gap-4 px-5 py-16">
        <h1 className="landing-display text-[2rem] font-bold">Verificar email</h1>
        {!token ? (
          <>
            <p role="alert">
              El enlace no es válido o ha caducado. Entra en la app y pide otro desde el aviso.
            </p>
            <Link to="/" className="fam-btn fam-btn--ink fam-btn--block min-h-11 text-center">
              Ir a la aplicación
            </Link>
          </>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
            <p>Escribe la contraseña con la que creaste la cuenta y entras directamente.</p>
            <label htmlFor={`${ids}-password`} className="text-sm font-bold">
              Contraseña
            </label>
            <input
              id={`${ids}-password`}
              className="w-full min-h-11 rounded-[4px] border-2 border-[var(--landing-ink)] bg-[var(--paper)] px-3 text-base"
              type="password"
              autoComplete="current-password"
              required
              maxLength={128}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {error && (
              <p role="alert" className="text-sm text-[#b91c1c]">
                {error}
              </p>
            )}
            <button
              type="submit"
              className="fam-btn fam-btn--ink fam-btn--block"
              disabled={busy || !password}
            >
              {busy ? 'Comprobando…' : 'Verificar y entrar'}
            </button>
            <p className="text-[0.9375rem] text-[var(--landing-muted)]">
              Si no has creado tú esta cuenta, no hagas nada: sin la contraseña no se activa.
            </p>
            <Link to="/login" className="min-h-11 text-center text-[0.875rem] font-bold underline">
              ¿No la recuerdas? Pide otra en «¿Has olvidado tu contraseña?»
            </Link>
          </form>
        )}
      </main>
    </div>
  );
}
