import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiErrorMessage } from '../../lib/coach/api';
import { requestPasswordReset, signInWithPassword, startSignUp } from '../../auth/accountAccess';
import { useConditionalPasskey, usePasskeyButton } from '../../hooks/usePasskeySignIn';
import { deviceHasPasskey } from '../../utils/passkeyDevice';
import { passkeyButtonLabel, passkeysSupported } from '../../utils/webauthn';

export type AccessStep = 'form' | 'forgot' | 'forgot-sent' | 'check-email';

const MIN_PASSWORD_LENGTH = 8;
const EMAIL_SHAPE = /^[^@\s]+@[^@\s.]+(\.[^@\s.]+)+$/;

// The shared access card (family.css, «Acceso único»): the same pieces in the four apps.
const input = 'fam-access__input';
const button = 'fam-access__btn';
const primary = 'fam-access__btn fam-access__btn--primary';
const textButton = 'fam-access__forgot';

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
  onStep,
  signUp = false,
  initialStep = 'form',
}: {
  alternatives?: ReactNode;
  active?: boolean;
  /** The card's title follows the step. */
  onStep?: (step: AccessStep) => void;
  /** Opened to create an account: nothing to recover and no passkey yet. */
  signUp?: boolean;
  /** Sent here to ask for another link: straight to it. */
  initialStep?: AccessStep;
}) {
  const { login } = useAuth();
  const ids = useId();
  const [step, setStep] = useState<AccessStep>(initialStep);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  /** The server did not take that password: only then a sign-up may be a forgotten one. */
  const [refused, setRefused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [withPasskeys] = useState(passkeysSupported);
  const [passkeyFirst] = useState(deviceHasPasskey);

  const passkeyVisible = active && withPasskeys && step === 'form';
  const stopPasskeyAutofill = useConditionalPasskey(passkeyVisible);
  const passkey = usePasskeyButton(passkeyVisible);

  const show = (next: AccessStep) => {
    setStep(next);
    onStep?.(next);
  };

  const run = async (action: () => Promise<void>, fallback: string) => {
    setError('');
    setBusy(true);
    try {
      await action();
    } catch (err) {
      setError(
        err instanceof AccessError
          ? err.message
          : navigator.onLine
            ? apiErrorMessage(err, fallback)
            : 'Sin conexión. Inténtalo cuando vuelva la red.',
      );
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
      setRefused(true);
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
        // Sign-up unavailable right now, whoever asks: say it, or a new address would keep retrying.
        throw new AccessError(
          statusOf(signUpCause) === 503
            ? `${wrong} Ahora mismo no se pueden crear cuentas nuevas.`
            : wrong,
        );
      }
      // The password is not needed any more, and there is no session yet: the email comes first.
      setPassword('');
      setShowPassword(false);
      show('check-email');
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
    if (signUp && password.length < MIN_PASSWORD_LENGTH) {
      setError(`La contraseña necesita al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
      return;
    }
    stopPasskeyAutofill();
    void run(continueWithEmail, 'No se ha podido entrar. Inténtalo de nuevo.');
  };

  const forgot = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await requestPasswordReset(email.trim());
      show('forgot-sent');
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

  const goTo = (next: AccessStep) => {
    setError('');
    show(next);
  };

  const alert = error && (
    <p role="alert" className="fam-access__error">
      {error}
    </p>
  );

  if (step === 'check-email') {
    return (
      <>
        <div role="status" className="flex flex-col gap-2">
          <p>
            <strong>Revisa tu correo.</strong> Si es tu primera vez, te hemos mandado un enlace a{' '}
            <strong>{email.trim()}</strong> para confirmarlo; después ya puedes entrar.
          </p>
          <p className="fam-access__hint">
            Si ya tenías cuenta con este email, la contraseña no era esa: te llega un aviso para
            entrar. Mira también en spam.
          </p>
        </div>
        <button type="button" className={primary} onClick={() => goTo('form')}>
          Volver
        </button>
        <button type="button" className={textButton} onClick={() => goTo('forgot')}>
          ¿Has olvidado tu contraseña?
        </button>
      </>
    );
  }

  if (step === 'forgot' || step === 'forgot-sent') {
    return (
      <form onSubmit={forgot} className="fam-access__form" noValidate>
        {step === 'forgot-sent' ? (
          <p role="status">
            Si hay una cuenta con ese email, te hemos enviado un enlace para elegir otra contraseña.
            Caduca en 30 minutos.
          </p>
        ) : (
          <>
            <p>Escribe tu email y te mandaremos un enlace para elegir una contraseña nueva.</p>
            <label className="fam-access__field">
              Email
              <input
                className={input}
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            {alert}
            <button type="submit" className={primary} disabled={busy || !email.trim()}>
              {busy ? 'Enviando…' : 'Enviar enlace'}
            </button>
          </>
        )}
        <button type="button" className={button} onClick={() => goTo('form')}>
          Volver
        </button>
      </form>
    );
  }

  // Same look first or last: only its place changes when this device already has a passkey.
  const passkeyButton = withPasskeys && (!signUp || passkeyFirst) && (
    <button
      type="button"
      className={button}
      aria-busy={passkey.busy}
      disabled={busy}
      onClick={signInWithPasskey}
    >
      <KeyRound size={16} aria-hidden="true" />
      {passkey.busy ? 'Esperando a la llave… Toca para cancelar' : passkeyButtonLabel()}
    </button>
  );

  return (
    <>
      {passkeyFirst && passkeyButton}
      {alternatives}
      {(alternatives || passkeyFirst) && <p className="fam-access__divider">o con tu email</p>}
      <form
        onSubmit={submit}
        className="fam-access__form"
        aria-label="Entrar o crear cuenta con email"
        noValidate
      >
        <label className="fam-access__field">
          Email
          <input
            className={input}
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
        </label>
        {/* The field is named by its own word only: the «Mostrar» button inside the label is not
            part of its name. */}
        <label className="fam-access__field">
          <span id={`${ids}-password-label`}>Contraseña</span>
          <span className="fam-access__password">
            <input
              className={input}
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              maxLength={128}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-labelledby={`${ids}-password-label`}
            />
            <button
              type="button"
              className="fam-access__btn fam-access__toggle"
              aria-pressed={showPassword}
              aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              onClick={() => setShowPassword((shown) => !shown)}
            >
              {showPassword ? (
                <EyeOff size={16} aria-hidden="true" />
              ) : (
                <Eye size={16} aria-hidden="true" />
              )}
              {showPassword ? 'Ocultar' : 'Mostrar'}
            </button>
          </span>
        </label>
        {(!signUp || refused) && (
          <button type="button" className={textButton} onClick={() => goTo('forgot')}>
            ¿Has olvidado tu contraseña?
          </button>
        )}
        {alert}
        <button type="submit" className={primary} disabled={busy}>
          {busy ? 'Un momento…' : 'Continuar'}
        </button>
      </form>
      {!passkeyFirst && passkeyButton}
    </>
  );
}
