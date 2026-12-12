import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { KeyRound } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiErrorMessage } from '../../lib/coach/api';
import { requestPasswordReset, signInWithPassword, startSignUp } from '../../auth/accountAccess';
import { useConditionalPasskey, usePasskeyButton } from '../../hooks/usePasskeySignIn';
import { deviceHasPasskey } from '../../utils/passkeyDevice';
import { passkeyButtonLabel, passkeysSupported } from '../../utils/webauthn';

type Step = 'form' | 'forgot' | 'forgot-sent' | 'check-email';

const MIN_PASSWORD_LENGTH = 8;
const EMAIL_SHAPE = /^[^@\s]+@[^@\s.]+(\.[^@\s.]+)+$/;

const field = 'fam-input';
const primary = 'fam-btn fam-btn--ink fam-btn--block';
const secondary = 'fam-btn fam-btn--block';
const linkButton = 'fam-textlink self-start text-[0.85rem]';

/** A message written here for the person, shown as it is. */
class AccessError extends Error {}

const statusOf = (error: unknown) =>
  (error as { response?: { status?: number } } | null)?.response?.status;

/**
 * Access card body, one door for signing in and signing up: Google (`alternatives`), then email and
 * password with a single «Continuar», and the passkey. «Continuar» signs in when the email and the
 * password belong to an account; otherwise it starts the sign-up, which asks to confirm the email
 * (the server never says whether the address had an account). If this device already signed in
 * with a passkey, its button goes first.
 *
 * @param active the card is on view: only then the passkey is offered in the email's autofill and
 *               a server challenge is kept ready for the button
 */
export default function EmailAccess({
  alternatives,
  active = true,
}: {
  alternatives?: ReactNode;
  active?: boolean;
}) {
  const { login } = useAuth();
  const ids = useId();
  const [step, setStep] = useState<Step>('form');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [withPasskeys] = useState(passkeysSupported);
  const [passkeyFirst] = useState(deviceHasPasskey);

  const passkeyVisible = active && withPasskeys && step === 'form';
  const stopPasskeyAutofill = useConditionalPasskey(passkeyVisible);
  const passkey = usePasskeyButton(passkeyVisible);

  const run = async (action: () => Promise<void>, fallback: string) => {
    setError('');
    setBusy(true);
    try {
      await action();
    } catch (err) {
      setError(err instanceof AccessError ? err.message : apiErrorMessage(err, fallback));
    } finally {
      setBusy(false);
    }
  };

  /**
   * Signs in; if the server does not recognise the email and password (the same 401 whether or not
   * the account exists), starts the sign-up with them. The confirmation email tells a new address
   * how to finish and an existing one that it already has an account.
   */
  const continueWithEmail = async () => {
    const address = email.trim();
    try {
      await login(await signInWithPassword(address, password));
      return;
    } catch (cause) {
      if (statusOf(cause) !== 401) throw cause;
      const wrong = apiErrorMessage(cause, 'Email o contraseña incorrectos.');
      if (password.length < MIN_PASSWORD_LENGTH) {
        throw new AccessError(
          `${wrong} Para crear una cuenta nueva, la contraseña necesita al menos ${MIN_PASSWORD_LENGTH} caracteres.`,
        );
      }
      try {
        await startSignUp(address, password);
      } catch (signUpCause) {
        // A password the sign-up rejects (too common, the email itself): say both things.
        if (statusOf(signUpCause) === 400) {
          throw new AccessError(
            `${wrong} Para crear una cuenta nueva: ${apiErrorMessage(signUpCause, 'elige otra contraseña.')}`,
          );
        }
        // Sign-up unavailable right now: what failed was the sign-in.
        throw new AccessError(wrong);
      }
      // The password is not needed any more, and there is no session yet: the email comes first.
      setPassword('');
      setShowPassword(false);
      setStep('check-email');
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const address = email.trim();
    if (!address || !password) {
      setError('Escribe tu email y tu contraseña.');
      return;
    }
    if (!EMAIL_SHAPE.test(address)) {
      setError('Escribe un email válido, como nombre@ejemplo.com.');
      return;
    }
    stopPasskeyAutofill();
    void run(continueWithEmail, 'No se ha podido entrar. Inténtalo de nuevo.');
  };

  const forgot = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await requestPasswordReset(email.trim());
      setStep('forgot-sent');
    }, 'No se ha podido enviar el enlace.');
  };

  // Nothing awaited before it: Safari only opens Face ID if it is asked for on the same tap.
  const signInWithPasskey = () => {
    setError('');
    passkey
      .signIn()
      .catch((err: unknown) =>
        setError(apiErrorMessage(err, 'No se ha podido entrar con la llave de acceso.')),
      );
  };

  const goTo = (next: Step) => {
    setError('');
    setStep(next);
  };

  const alert = error && (
    <p role="alert" className="text-sm text-[#b91c1c]">
      {error}
    </p>
  );

  if (step === 'check-email') {
    return (
      <div className="flex w-full flex-col gap-3">
        <div role="status" className="flex flex-col gap-2 text-[0.95rem]">
          <p>
            <strong>Revisa tu correo.</strong> Si es tu primera vez, te hemos mandado un enlace a{' '}
            <strong>{email.trim()}</strong> para confirmarlo; después ya puedes entrar.
          </p>
          <p className="text-[0.85rem] text-[var(--fam-muted)]">
            Si ya tenías cuenta con este email, la contraseña no era esa: te llega un aviso para
            entrar. Mira también en spam.
          </p>
        </div>
        <button type="button" className={primary} onClick={() => goTo('form')}>
          Volver
        </button>
        <button type="button" className={linkButton} onClick={() => goTo('forgot')}>
          ¿Has olvidado tu contraseña?
        </button>
      </div>
    );
  }

  if (step === 'forgot' || step === 'forgot-sent') {
    return (
      <form onSubmit={forgot} className="flex w-full flex-col gap-3" noValidate>
        {step === 'forgot-sent' ? (
          <p role="status" className="text-[0.95rem]">
            Si hay una cuenta con ese email, te hemos enviado un enlace para elegir otra contraseña.
            Caduca en 30 minutos.
          </p>
        ) : (
          <>
            <p className="text-[0.95rem]">
              Escribe tu email y te mandaremos un enlace para elegir una contraseña nueva.
            </p>
            <label htmlFor={`${ids}-forgot`} className="fam-label">
              Email
            </label>
            <input
              id={`${ids}-forgot`}
              className={field}
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            {alert}
            <button type="submit" className={primary} disabled={busy || !email.trim()}>
              {busy ? 'Enviando…' : 'Enviar enlace'}
            </button>
          </>
        )}
        <button type="button" className={linkButton} onClick={() => goTo('form')}>
          Volver
        </button>
      </form>
    );
  }

  const passkeyButton = withPasskeys && (
    <button
      type="button"
      className={passkeyFirst ? primary : secondary}
      aria-busy={passkey.busy}
      disabled={busy}
      onClick={signInWithPasskey}
    >
      <KeyRound size={16} aria-hidden="true" />
      {passkey.busy ? 'Esperando a la llave… Toca para cancelar' : passkeyButtonLabel()}
    </button>
  );

  return (
    <div className="flex w-full flex-col gap-3">
      {passkeyFirst && passkeyButton}
      {alternatives}
      {(alternatives || passkeyFirst) && <p className="fam-divider">o con tu email</p>}
      <form
        onSubmit={submit}
        className="flex flex-col gap-3"
        aria-label="Entrar o crear cuenta con email"
        noValidate
      >
        <label htmlFor={`${ids}-email`} className="fam-label">
          Email
        </label>
        <input
          id={`${ids}-email`}
          className={field}
          type="email"
          inputMode="email"
          autoComplete={withPasskeys ? 'username webauthn' : 'username'}
          autoCapitalize="none"
          spellCheck={false}
          required
          maxLength={254}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <label htmlFor={`${ids}-password`} className="fam-label">
          Contraseña
        </label>
        <div className="fam-password">
          <input
            id={`${ids}-password`}
            className={field}
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            required
            maxLength={128}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-describedby={`${ids}-hint`}
          />
          <button
            type="button"
            className="fam-password__toggle"
            aria-pressed={showPassword}
            aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            onClick={() => setShowPassword((shown) => !shown)}
          >
            {showPassword ? 'Ocultar' : 'Mostrar'}
          </button>
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <p id={`${ids}-hint`} className="text-[0.8rem] text-[var(--fam-muted)]">
            Si es nueva, mínimo {MIN_PASSWORD_LENGTH} caracteres.
          </p>
          <button
            type="button"
            className="fam-textlink fam-textlink--sm"
            onClick={() => goTo('forgot')}
          >
            ¿Has olvidado tu contraseña?
          </button>
        </div>
        {alert}
        <button type="submit" className={`${primary} fam-btn--lg mt-1`} disabled={busy}>
          {busy ? 'Un momento…' : 'Continuar'}
        </button>
      </form>
      {!passkeyFirst && passkeyButton}
    </div>
  );
}
