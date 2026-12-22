import { useEffect, useRef, useState } from 'react';

const START = '/demo/dashboard';
const POSTER = '/landing/dashboard';
const DESKTOP = '(min-width: 1024px)';

// Real width in points of an iPhone 17 screen (402 x 874): the app renders at that size and is scaled down.
const IPHONE_W = 402;

// The real /demo, in a phone body. On a computer the phone shows a still of the demo's first
// screen and the app only loads when the visitor chooses to use it: until then it costs nothing
// and cannot take the keyboard away from the page. On phones and tablets the still opens the demo
// at full screen, where it already is phone-sized.
export default function LandingLiveDemo() {
  const [desktop, setDesktop] = useState(() => window.matchMedia(DESKTOP).matches);
  const [active, setActive] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const mq = window.matchMedia(DESKTOP);
    const sync = () => setDesktop(mq.matches);
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const screen = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = screen.current;
    if (!el || !desktop) return;
    const fit = () => el.style.setProperty('--live-scale', String(el.clientWidth / IPHONE_W));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [desktop]);

  const poster = (
    <img
      src={`${POSTER}-520.webp`}
      srcSet={`${POSTER}-520.webp 520w, ${POSTER}.webp 860w`}
      sizes="390px"
      alt="Panel principal de la demo con el peso de hoy, el total perdido y la fecha estimada"
      width="860"
      height="1870"
      loading="lazy"
      className="landing-live__poster"
    />
  );

  return (
    <figure className="landing-live-wrap">
      <div className="landing-phone landing-live">
        <div ref={screen} className="landing-live__screen">
          {desktop ? (
            <>
              {/* The still stays under the app until it has loaded, so the phone is never empty. */}
              {!loaded && poster}
              {active ? (
                <iframe
                  ref={frame}
                  src={START}
                  title="Demo de Ascension"
                  className={`landing-live__frame${loaded ? '' : ' is-loading'}`}
                  onLoad={() => {
                    setLoaded(true);
                    frame.current?.focus();
                  }}
                />
              ) : (
                // The whole screen is a tap target; the labelled button sits under the phone.
                <button
                  type="button"
                  className="landing-live__use"
                  tabIndex={-1}
                  aria-hidden="true"
                  onClick={() => setActive(true)}
                />
              )}
            </>
          ) : (
            <>
              {poster}
              {/* On phones the still itself opens the demo; «Probar la demo» beside it is the accessible way in. */}
              {/* eslint-disable-next-line jsx-a11y/anchor-has-content */}
              <a href={START} className="absolute inset-0" tabIndex={-1} aria-hidden="true" />
            </>
          )}
        </div>
      </div>
      {desktop && !active && (
        <button
          type="button"
          className="p-btn p-btn--lg landing-live__start"
          onClick={() => setActive(true)}
        >
          Usar la demo aquí
        </button>
      )}
    </figure>
  );
}
