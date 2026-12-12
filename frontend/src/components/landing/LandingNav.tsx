import { useEffect, useRef, type MouseEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import SiteHeader from './SiteHeader';
import { SIGN_IN, SIGN_UP } from './routes';
import type { Audience } from './portada/audience';
import { useAuthLinkState } from './authOverlay';
import { useAuth } from '../../context/AuthContext';
import { PASSKEY_TRIED_STATE, quickPasskeyWanted } from '../../utils/passkeyDevice';

type Props = {
  audience?: Audience;
  onAudience?: (next: Audience) => void;
  /** Off inside the Google Play app: the coaches' landing shows the plans' prices. */
  showCoaches?: boolean;
};

const AUDIENCES: { id: Audience; label: string }[] = [
  { id: 'athlete', label: 'Atletas' },
  { id: 'coach', label: 'Entrenadores' },
];

// Brand on the left, who the landing talks to in the middle (athletes or coaches) and the way in
// on the right. The access opens on top of the landing.
export default function LandingNav({
  audience = 'athlete',
  onAudience,
  showCoaches = true,
}: Props) {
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
      {showCoaches && (
        <div className="p-seg" role="group" aria-label="Para quién">
          {AUDIENCES.map((a) => (
            <button
              key={a.id}
              type="button"
              aria-pressed={audience === a.id}
              onClick={() => onAudience?.(a.id)}
            >
              {a.label}
            </button>
          ))}
        </div>
      )}
      <div className="p-nav__end">
        <Link to={SIGN_IN} state={authState} className="p-btn" onClick={passkeyOnTap}>
          Iniciar sesión
        </Link>
        <Link to={SIGN_UP} state={authState} className="p-btn p-btn--ink">
          {audience === 'coach' ? 'Probar 14 días' : 'Crear mi cuenta'}
        </Link>
      </div>
    </SiteHeader>
  );
}
