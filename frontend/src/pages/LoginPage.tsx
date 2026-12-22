import { useState } from 'react';
import { readSessionExpired } from '../auth/sessionExpired';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import GoogleSignInButton from '../components/GoogleSignInButton';
import EmailAccess from '../components/landing/EmailAccess';
import AuthDialog from '../components/landing/AuthDialog';
import SiteHeader from '../components/landing/SiteHeader';
import Wall from '../components/landing/portada/wall';
import { useAuth } from '../context/AuthContext';
import { usePasskeyAutoSignIn } from '../hooks/usePasskeySignIn';
import api from '../api/client';
import { PASSKEY_TRIED_STATE } from '../utils/passkeyDevice';
import '../components/landing/landing.css';
import '../components/landing/portada/portada.css';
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
  // If it was already asked for on «Iniciar sesión» and closed, it does not open on its own again.
  const passkeyTried = Boolean(
    (location.state as Record<string, unknown> | null)?.[PASSKEY_TRIED_STATE],
  );
  usePasskeyAutoSignIn(!passkeyTried);
  const [expired] = useState(() => readSessionExpired() !== null);

  // Over the landing its own H1 stays the only one of the page.
  const Title = overlay ? 'h2' : 'h1';
  // The shared access card (family.css, «Acceso único»), the same in the four apps.
  const card = (
    <div className="fam-access">
      <Title id="entrar-title" className="fam-access__title">
        Entra en Ascension
      </Title>
      {expired ? (
        <p className="fam-access__sub" role="status">
          Tu sesión ha caducado. Entra otra vez y seguirás donde estabas.
        </p>
      ) : (
        <p className="fam-access__sub">Si es tu primera vez, se crea tu cuenta.</p>
      )}
      <EmailAccess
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
    <div className="landing portada p-acceso-page">
      <SiteHeader>
        <Link to="/" className="fam-navlink">
          ← Volver
        </Link>
      </SiteHeader>
      <main className="p-acceso">
        <Wall audience="athlete" />
        {/* .fam for the family pieces inside (Google's button); .portada keeps its colours. */}
        <div className="p-acceso__card fam portada">
          {card}
          {/* The demo hides the plans' prices inside the Google Play app (CoachPlanPage). */}
          <a href="/demo" className="fam-access__btn fam-access-demo">
            Probar la demo sin registrarte
          </a>
        </div>
      </main>
    </div>
  );
}
