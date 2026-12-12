import { useEffect, useRef, type MouseEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import SiteHeader from './SiteHeader';
import { SIGN_IN } from './routes';
import { useAuthLinkState } from './authOverlay';
import { useAuth } from '../../context/AuthContext';
import { PASSKEY_TRIED_STATE, quickPasskeyWanted } from '../../utils/passkeyDevice';

const links = [
  { href: '#funciones', label: 'Funciones' },
  { href: '#pruebalo', label: 'Pruébalo' },
  { href: '#entrenadores', label: 'Entrenadores' },
  { href: '/demo', label: 'Demo' },
];

export default function LandingNav({ showCoaches = true }: { showCoaches?: boolean }) {
  const navigate = useNavigate();
  const { login } = useAuth();
  const authState = useAuthLinkState();
  // With a passkey on this device, «Iniciar sesión» opens Face ID or the fingerprint on the same
  // tap (with the challenge already asked for: Safari does not open it after waiting for the
  // server). Its code loads apart and only on those devices.
  const passkeyTap = useRef<typeof import('../../utils/passkeyOnTap') | null>(null);
  useEffect(() => {
    if (!quickPasskeyWanted()) return;
    let cancelled = false;
    let stop: (() => void) | undefined;
    void import('../../utils/passkeyOnTap').then((module) => {
      if (cancelled) return;
      passkeyTap.current = module;
      stop = module.preparePasskeyTap();
    });
    return () => {
      cancelled = true;
      stop?.();
      passkeyTap.current = null;
    };
  }, []);

  const passkeyOnTap = (event: MouseEvent) => {
    const module = passkeyTap.current;
    const ceremony = module?.takePasskeyTap();
    if (!module || !ceremony) return;
    event.preventDefault();
    void module.passkeySignIn(login, { automatic: true, ceremony }).then((ok) => {
      // If it is closed, the usual access (without asking for it again).
      if (!ok) navigate(SIGN_IN, { state: { ...authState, [PASSKEY_TRIED_STATE]: true } });
    });
  };

  return (
    <SiteHeader>
      <nav aria-label="Secciones" className="fam-nav">
        {links
          .filter((l) => showCoaches || l.href !== '#entrenadores')
          .map((l) => (
            <a key={l.href} href={l.href} className="fam-navlink">
              {l.label}
            </a>
          ))}
      </nav>
      <Link to={SIGN_IN} state={authState} className="fam-btn fam-btn--ink" onClick={passkeyOnTap}>
        Iniciar sesión
      </Link>
    </SiteHeader>
  );
}
