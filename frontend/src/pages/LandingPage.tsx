import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import LandingNav, { AudienceSwitch } from '../components/landing/LandingNav';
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

  // One arrow. In the hero it points down. Once used it stays at the bottom and walks the page a
  // section at a time; at the end, or when the page is scrolled by hand, it turns round and takes
  // you back to the top.
  const [stepping, setStepping] = useState(false);
  const [atEnd, setAtEnd] = useState(false);
  const [moved, setMoved] = useState(false);
  // The closing block has its own sign-up: the bar at the bottom would repeat it.
  const closeRef = useRef<HTMLElement>(null);
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    const el = closeRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) =>
      setClosing(e.isIntersecting || e.boundingClientRect.top < 0),
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const stick = heroGone && !closing;
  const floating = stepping || heroGone;
  const goesDown = !floating || (stepping && !atEnd);
  const onArrow = useCallback(() => {
    const box = document.querySelector<HTMLElement>('.landing');
    if (!box) return;
    const behavior = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      ? 'auto'
      : 'smooth';
    if (!goesDown) {
      setStepping(false);
      box.scrollTo({ top: 0, behavior });
      return;
    }
    const by = nextStop(box);
    if (by === null) return;
    setAtEnd(false);
    setStepping(true);
    box.scrollBy({ top: by, behavior });
  }, [goesDown]);
  useEffect(() => {
    const box = document.querySelector<HTMLElement>('.landing');
    if (!box) return;
    const byHand = () => setStepping(false);
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as Element | null)?.classList?.contains('p-down')) return;
      if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '].includes(e.key))
        byHand();
    };
    const onScroll = () => {
      setAtEnd(nextStop(box) === null);
      setMoved(box.scrollTop > 24);
    };
    // The sections below the hero arrive late: when the page grows, the end moves.
    const grows = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(onScroll);
    const main = box.querySelector('main');
    if (grows && main) grows.observe(main);
    box.addEventListener('wheel', byHand, { passive: true });
    box.addEventListener('touchmove', byHand, { passive: true });
    box.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('keydown', onKey);
    return () => {
      box.removeEventListener('wheel', byHand);
      box.removeEventListener('touchmove', byHand);
      box.removeEventListener('scroll', onScroll);
      window.removeEventListener('keydown', onKey);
      grows?.disconnect();
    };
  }, []);
  // Back at the top, the arrow goes back to the hero.
  useEffect(() => {
    if (!heroGone) setStepping(false);
  }, [heroGone]);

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
      <LandingNav audience={audience} />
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
            {!androidApp && <AudienceSwitch audience={audience} />}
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
            className={`p-down${moved ? ' is-moved' : ''}${heroGone ? ' is-raised' : ''}${goesDown ? '' : ' is-up'}`}
            aria-label={goesDown ? (floating ? 'Siguiente sección' : 'Ver más') : 'Volver arriba'}
            onClick={onArrow}
          >
            <DownIcon />
          </button>
        </section>

        <Suspense fallback={null}>
          {shown === 'coach' ? <CoachSections dark={dark} /> : <AthleteSections />}
          <HashOnLoad />
        </Suspense>

        <section ref={closeRef} className="p-cierre" aria-labelledby="p-close-title">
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
      <div className={`p-stick${stick ? ' is-on' : ''}`} aria-hidden={!stick}>
        <Link
          to={SIGN_UP}
          state={authState}
          className="p-btn p-btn--ink p-btn--lg"
          tabIndex={stick ? undefined : -1}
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

function DownIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <path d="M3 6l5 5 5-5" />
    </svg>
  );
}

/** How far down the next section starts (just under the header), or null at the end. */
function nextStop(box: HTMLElement): number | null {
  const head = document.querySelector('.landing header')?.getBoundingClientRect().bottom ?? 0;
  const gap = 40;
  // Where each section's content starts (its top padding), not its first child: that one may
  // still be sliding in.
  const next = [...box.querySelectorAll<HTMLElement>('main > section:not(.p-wall)')]
    .map((sec) => sec.getBoundingClientRect().top + parseFloat(getComputedStyle(sec).paddingTop))
    .find((top) => top > head + gap + 8);
  const room = box.scrollHeight - box.clientHeight - box.scrollTop;
  if (next === undefined || room <= 2) return null;
  return Math.min(next - head - gap, room);
}
