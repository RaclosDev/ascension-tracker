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
import '../components/landing/access.css';
import '../components/landing/portada/portada.css';
import '../components/landing/portada/acceso.css';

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

  // Over the landing its own H1 stays the only one of the page.
  const Title = overlay ? 'h2' : 'h1';
  const card = (
    <section className="fam-card landing-rise" aria-labelledby="entrar-title">
      <Title id="entrar-title" className="fam-card__title">
        Entra en Ascension
      </Title>
      <p className="fam-card__sub">Si es tu primera vez, se crea tu cuenta.</p>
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
      <p className="fam-legal">
        Al continuar aceptas los <a href="/terminos">términos</a> y la{' '}
        <a href="/privacidad">privacidad</a>.
      </p>
    </section>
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
        <div className="p-nav__end">
          <Link to="/" className="p-nav__link">
            ← Volver
          </Link>
        </div>
      </SiteHeader>
      <main className="p-acceso">
        <Wall audience="athlete" />
        <div className="p-acceso__card fam portada">
          {card}
          {/* The demo hides the plans' prices inside the Google Play app (CoachPlanPage). */}
          <a href="/demo" className="fam-btn fam-auth__demo">
            Probar la demo sin registrarte
          </a>
        </div>
      </main>
    </div>
  );
}
