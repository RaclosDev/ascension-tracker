import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import LandingNav from '../components/landing/LandingNav';
import LandingFooter from '../components/landing/LandingFooter';
import Wall from '../components/landing/portada/wall';
// Lo de debajo del hero va en su propio trozo: el primer pintado solo carga el hero.
const AthleteSections = lazy(() => import('../components/landing/portada/athletes'));
const CoachSections = lazy(() => import('../components/landing/portada/coaches'));
import { Reveal } from '../components/landing/portada/reveal';
import { useAudience, type Audience } from '../components/landing/portada/audience';
import { SIGN_UP } from '../components/landing/routes';
import { useAuthLinkState } from '../components/landing/authOverlay';
import { isAndroidApp } from '../lib/android/app';
import { useResolvedColorMode } from '../utils/colorMode';
import { usePageTitle } from '../hooks/usePageTitle';
import copyJson from '../components/landing/portada/copy.json';
import '../components/landing/landing.css';
import '../components/landing/portada/portada.css';

// The words of each landing; scripts/prerender-landing.mjs writes them into the static HTML too.
const COPY = copyJson satisfies Record<Audience, unknown>;

const DEFAULT_META = COPY.athlete.meta;

/** Each landing describes itself to search engines and link previews. */
function useMetaDescription(text: string) {
  useEffect(() => {
    const tags = document.querySelectorAll<HTMLMetaElement>(
      'meta[name="description"], meta[property="og:description"]',
    );
    tags.forEach((tag) => tag.setAttribute('content', text));
    return () => tags.forEach((tag) => tag.setAttribute('content', DEFAULT_META));
  }, [text]);
}

// The entry for signed-out visitors everywhere (website, installed app and the Google Play app):
// two landings in one, for athletes and for coaches, over a wall of cards like the app's. Signing
// in opens on top of it (/login). Inside the Google Play app the coaches' side goes: it shows the
// plans' prices.
export default function LandingPage() {
  const [androidApp] = useState(isAndroidApp);
  const audience = useAudience(!androidApp);
  const [shown, setShown] = useState(audience);
  const [leaving, setLeaving] = useState(false);
  // The wall is decoration: it mounts once the headline has painted, off the first render's work.
  const [wallReady, setWallReady] = useState(false);
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 1));
    const cancel = window.cancelIdleCallback ?? window.clearTimeout;
    const id = idle(() => setWallReady(true));
    return () => cancel(id);
  }, []);
  const dark = useResolvedColorMode() === 'dark';
  const authState = useAuthLinkState();
  // On phones the header keeps only the way in; once the headline is gone, the sign-up waits at
  // the bottom.
  const heroRef = useRef<HTMLElement>(null);
  const [heroGone, setHeroGone] = useState(false);
  useEffect(() => {
    const el = heroRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setHeroGone(!e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);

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

  usePageTitle(COPY[shown].pageTitle);
  useMetaDescription(COPY[shown].meta);

  const copy = COPY[shown];
  return (
    <div className="landing portada">
      <LandingNav audience={audience} showCoaches={!androidApp} />
      <p className="sr-only" role="status">
        {shown === audience
          ? shown === 'coach'
            ? 'Portada para entrenadores'
            : 'Portada para atletas'
          : ''}
      </p>
      <main className={`p-modo${leaving ? ' is-leaving' : ''}`}>
        <section ref={heroRef} className="p-wall" aria-labelledby="p-title">
          {wallReady && <Wall audience={shown} />}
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
            {copy.note.length > 0 && (
              <ul className="p-trust" aria-label="Lo que conviene saber">
                {copy.note.map((n) => (
                  <li key={n}>
                    <a href="#precios">{n}</a>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <p className="p-hero__foot">{copy.foot}</p>
          <button
            type="button"
            className="p-down"
            aria-label="Ver más"
            onClick={() =>
              (heroRef.current?.nextElementSibling as HTMLElement | null)?.scrollIntoView({
                behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
                  ? 'auto'
                  : 'smooth',
              })
            }
          >
            <svg
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              aria-hidden="true"
            >
              <path d="M3 6l5 5 5-5" />
            </svg>
          </button>
        </section>

        <Suspense fallback={null}>
          {shown === 'coach' ? <CoachSections dark={dark} /> : <AthleteSections />}
          <HashOnLoad />
        </Suspense>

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
                {copy.secondary.label}
              </a>
            </Reveal>
          </div>
        </section>
      </main>
      <div className={`p-stick${heroGone ? ' is-on' : ''}`} aria-hidden={!heroGone}>
        <Link
          to={SIGN_UP}
          state={authState}
          className="p-btn p-btn--ink p-btn--lg"
          tabIndex={heroGone ? undefined : -1}
        >
          {copy.primary}
        </Link>
      </div>
      <LandingFooter />
    </div>
  );
}

/** Si se entra con un ancla (/entrenadores#precios), la sección llega en diferido: se baja a ella al montarse. */
function HashOnLoad() {
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (id) document.getElementById(id)?.scrollIntoView();
  }, []);
  return null;
}
