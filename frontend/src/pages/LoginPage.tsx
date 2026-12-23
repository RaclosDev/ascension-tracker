import { useState } from 'react';
import { readSessionExpired } from '../auth/sessionExpired';
import { useLocation, useNavigate } from 'react-router-dom';
import GoogleSignInButton from '../components/GoogleSignInButton';
import EmailAccess, { type AccessStep } from '../components/landing/EmailAccess';
import AuthDialog from '../components/landing/AuthDialog';
import AccessPage from '../components/landing/AccessPage';
import { useAuth } from '../context/AuthContext';
import { usePasskeyAutoSignIn } from '../hooks/usePasskeySignIn';
import api from '../api/client';
import { peekPendingInvitation } from '../lib/coach/api';
import { PASSKEY_TRIED_STATE } from '../utils/passkeyDevice';
import { RECOVER_STATE } from '../components/landing/authOverlay';
import '../components/landing/landing.css';
import '../components/landing/access.css';

/**
 * /login and /registro: the same door to sign in or create the account (Google, email with
 * password and passkey). With an email, «Continuar» signs in when the account exists and, if not,
 * starts it. `overlay`: opened on top of the landing (see authOverlay.ts), in a window.
 */
export default function LoginPage({ overlay = false }: { overlay?: boolean }) {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [initialStep] = useState<AccessStep>(() =>
    (location.state as Record<string, unknown> | null)?.[RECOVER_STATE] ? 'forgot' : 'form',
  );
  // If it was already asked for on «Iniciar sesión» and closed, it does not open on its own again.
  const passkeyTried = Boolean(
    (location.state as Record<string, unknown> | null)?.[PASSKEY_TRIED_STATE],
  );
  usePasskeyAutoSignIn(!passkeyTried && initialStep === 'form');
  const [expired] = useState(() => readSessionExpired() !== null);
  // They opened a coach's link: the card says so, as it is what opens after signing in.
  const [invited] = useState(() => peekPendingInvitation() !== null);

  const [step, setStep] = useState<AccessStep>(initialStep);
  const forgot = step === 'forgot' || step === 'forgot-sent';
  const signUp = location.pathname === '/registro';

  // Over the landing its own H1 stays the only one of the page.
  const Title = overlay ? 'h2' : 'h1';
  // The shared access card (family.css, «Acceso único»), the same in the four apps.
  const card = (
    <div className="fam-access">
      <Title id="entrar-title" className="fam-access__title">
        {forgot ? 'Recupera tu contraseña' : signUp ? 'Crea tu cuenta' : 'Entra en Ascension'}
      </Title>
      {forgot ? null : invited ? (
        <p className="fam-access__sub">
          <strong>Tu entrenador te ha invitado.</strong> Si es tu primera vez, se crea tu cuenta.
        </p>
      ) : expired ? (
        <p className="fam-access__sub" role="status">
          Tu sesión ha caducado. Entra otra vez y seguirás donde estabas.
        </p>
      ) : (
        <p className="fam-access__sub">
          {signUp
            ? 'Si ya tienes una, entras con ella.'
            : 'Si es tu primera vez, se crea tu cuenta.'}
        </p>
      )}
      <EmailAccess
        onStep={setStep}
        initialStep={initialStep}
        signUp={signUp}
        alternatives={
          <GoogleSignInButton
            onCredential={async (credential) => {
              const res = await api.post<{ token?: string }>('/auth/login', {
                token: credential,
              });
              if (!res.data.token) throw new Error('Invalid authentication response');
              await login(res.data.token);
            }}
          />
        }
      />
      <p className="fam-access__legal">
        Al continuar aceptas las <a href="/terminos">condiciones de uso</a> y la{' '}
        <a href="/privacidad">privacidad</a>.
      </p>
    </div>
  );

  if (overlay) {
    return (
      <AuthDialog
        labelledBy="entrar-title"
        onClose={() => {
          // Opened from the page below: going back leaves it as it was (scroll included).
          if ((window.history.state?.idx ?? 0) > 0) navigate(-1);
          else navigate('/', { replace: true });
        }}
      >
        {card}
      </AuthDialog>
    );
  }

  // Opened on its own: the landing's header and its wall of cards behind the card, as in PorrApp.
  return (
    <AccessPage>
      {card}
      {/* The demo hides the plans' prices inside the Google Play app (CoachPlanPage). */}
      <a href="/demo" className="fam-access__btn fam-access-demo">
        Probar la demo sin registrarte
      </a>
    </AccessPage>
  );
}
