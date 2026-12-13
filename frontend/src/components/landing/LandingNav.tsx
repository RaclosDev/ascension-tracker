import { useEffect, useRef, type MouseEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import SiteHeader from './SiteHeader';
import { SIGN_IN } from './routes';
import { audiencePath, type Audience } from './portada/audience';
import { useAuthLinkState } from './authOverlay';
import { useAuth } from '../../context/AuthContext';
import { PASSKEY_TRIED_STATE, quickPasskeyWanted } from '../../utils/passkeyDevice';

const AUDIENCES: { id: Audience; label: string }[] = [
  { id: 'athlete', label: 'Atletas' },
  { id: 'coach', label: 'Entrenadores' },
];

// Sections in the order they appear on each landing, then the full demo: the same pattern as
// LoopDeck and PorrApp.
const SECTIONS: Record<Audience, { href: string; label: string }[]> = {
  athlete: [
    { href: '#como-funciona', label: 'Cómo funciona' },
    { href: '#pruebalo', label: 'Pruébalo' },
    { href: '#progreso', label: 'Progreso' },
    { href: '/demo', label: 'Demo' },
  ],
  coach: [
    { href: '#como-funciona', label: 'Cómo funciona' },
    { href: '#revision', label: 'Revisión' },
    { href: '#precios', label: 'Precios' },
    { href: '/demo/entrenador', label: 'Demo' },
  ],
};

/** Who the landing talks to: athletes or coaches. It sits above the headline. */
export function AudienceSwitch({ audience }: { audience: Audience }) {
  return (
    <nav className="p-seg" aria-label="Para quién">
      {AUDIENCES.map((a) => (
        <Link
          key={a.id}
          to={audiencePath(a.id)}
          aria-current={audience === a.id ? 'page' : undefined}
        >
          {a.label}
        </Link>
      ))}
    </nav>
  );
}

// The same header as LoopDeck and PorrApp: brand on the left; the sections, the demo and the one
// way in on the right. The access opens on top of the landing.
export default function LandingNav({ audience = 'athlete' }: { audience?: Audience }) {
  const navigate = useNavigate();
  const { login } = useAuth();
  const authState = useAuthLinkState();
  // With a passkey on this device, «Entrar» opens Face ID or the fingerprint on the same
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
      <nav className="fam-nav" aria-label="Secciones">
        {SECTIONS[audience].map((section) => (
          <a key={section.href} className="fam-navlink" href={section.href}>
            {section.label}
          </a>
        ))}
      </nav>
      {/* One way in: signing in and signing up are the same door. */}
      <Link
        to={SIGN_IN}
        state={authState}
        className="p-btn p-btn--ink fam-entrar"
        onClick={passkeyOnTap}
      >
        Entrar
      </Link>
    </SiteHeader>
  );
}
