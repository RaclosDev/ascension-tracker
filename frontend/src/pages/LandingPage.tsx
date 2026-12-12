import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import LandingNav from '../components/landing/LandingNav';
import LandingFooter from '../components/landing/LandingFooter';
import Wall from '../components/landing/portada/wall';
import AthleteSections from '../components/landing/portada/athletes';
import CoachSections from '../components/landing/portada/coaches';
import { Reveal } from '../components/landing/portada/reveal';
import { useAudience, type Audience } from '../components/landing/portada/audience';
import { SIGN_UP } from '../components/landing/routes';
import { useAuthLinkState } from '../components/landing/authOverlay';
import { isAndroidApp } from '../lib/android/app';
import { useResolvedColorMode } from '../utils/colorMode';
import '../components/landing/landing.css';
import '../components/landing/portada/portada.css';

const COPY = {
  athlete: {
    title: ['Deja de adivinar.', 'Empieza a progresar.'],
    lede: 'Tus series, tus comidas y tu peso en la misma app, para ver de un vistazo si vas hacia tu objetivo. Gratis, en español y también sin conexión.',
    primary: 'Crear mi cuenta gratis',
    secondary: { label: 'Probar la demo', href: '/demo' },
    foot: 'Una semana de ejemplo de una atleta',
    close: ['Lo que apuntas hoy,', 'lo notas en un mes.'],
    closeText:
      'Crea tu cuenta gratis y registra tu primer entreno, o prueba la demo sin registrarte.',
    closeCta: 'Crear mi cuenta',
  },
  coach: {
    title: ['Deja de perseguir.', 'Empieza a dirigir.'],
    lede: 'En un panel ves quién ha entrenado, quién lleva días sin apuntar nada y quién espera tu respuesta. Programas, recetas y seguimientos, en el mismo sitio que tus atletas.',
    primary: 'Probar 14 días gratis',
    secondary: { label: 'Ver la demo del entrenador', href: '/demo/entrenador' },
    foot: 'Atletas y avisos de ejemplo',
    close: ['Menos mensajes.', 'Mejores semanas.'],
    closeText:
      'Invita a tus atletas con un enlace y prueba el plan Pro 14 días gratis, sin tarjeta.',
    closeCta: 'Probar 14 días gratis',
  },
} satisfies Record<Audience, unknown>;

// The entry for signed-out visitors everywhere (website, installed app and the Google Play app):
// two landings in one, for athletes and for coaches, over a wall of cards like the app's. Signing
// in opens on top of it (/login). Inside the Google Play app the coaches' side goes: it shows the
// plans' prices.
export default function LandingPage() {
  const [androidApp] = useState(isAndroidApp);
  const [audience, setAudience] = useAudience(!androidApp);
  const [shown, setShown] = useState(audience);
  const [leaving, setLeaving] = useState(false);
  const dark = useResolvedColorMode() === 'dark';
  const authState = useAuthLinkState();

  // Switching fades the page out, swaps it and brings it back from the top.
  useEffect(() => {
    if (audience === shown) return;
    const quiet = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    setLeaving(true);
    const t = window.setTimeout(
      () => {
        setShown(audience);
        setLeaving(false);
        document.querySelector('.landing')?.scrollTo({ top: 0 });
      },
      quiet ? 0 : 240,
    );
    return () => window.clearTimeout(t);
  }, [audience, shown]);

  const copy = COPY[shown];
  return (
    <div className="landing portada">
      <LandingNav audience={audience} onAudience={setAudience} showCoaches={!androidApp} />
      <main className={`p-modo${leaving ? ' is-leaving' : ''}`}>
        <section className="p-wall" aria-labelledby="p-title">
          <Wall audience={shown} />
          <div className="p-hero">
            <h1 id="p-title" className="p-display">
              {copy.title[0]} <em>{copy.title[1]}</em>
            </h1>
            <p className="p-lede">{copy.lede}</p>
            <div className="p-cta">
              <Link to={SIGN_UP} state={authState} className="p-btn p-btn--ink p-btn--lg">
                {copy.primary}
              </Link>
              <a href={copy.secondary.href} className="p-btn p-btn--lg">
                {copy.secondary.label}
              </a>
            </div>
          </div>
          <p className="p-hero__foot">{copy.foot}</p>
        </section>

        {shown === 'coach' ? <CoachSections dark={dark} /> : <AthleteSections />}

        <section className="p-cierre" aria-labelledby="p-close-title">
          <div>
            <div>
              <Reveal as="h2" id="p-close-title" className="p-display">
                {copy.close[0]}
                <br />
                <em>{copy.close[1]}</em>
              </Reveal>
              <Reveal as="p" delay={80}>
                {copy.closeText}
              </Reveal>
            </div>
            <Reveal className="p-cta" delay={140}>
              <Link to={SIGN_UP} state={authState} className="p-btn p-btn--ink p-btn--lg">
                {copy.closeCta}
              </Link>
              <a href={copy.secondary.href} className="p-btn p-btn--lg">
                Probar la demo
              </a>
            </Reveal>
          </div>
        </section>
      </main>
      <LandingFooter />
    </div>
  );
}
