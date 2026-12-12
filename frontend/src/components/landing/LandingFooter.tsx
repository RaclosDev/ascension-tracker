import { useEffect, useRef } from 'react';

// The foot of the landing: the project's links and the name across the whole width.
export default function LandingFooter() {
  const giant = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = giant.current;
    const box = el?.parentElement;
    if (!el || !box) return;
    const fit = () => {
      el.style.fontSize = '100px';
      el.style.fontSize = `${(100 * box.clientWidth * 0.94) / el.scrollWidth}px`;
    };
    fit();
    // Only the width matters: a ResizeObserver on the box would see its own height change.
    window.addEventListener('resize', fit);
    void document.fonts?.ready.then(fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  return (
    <footer className="p-pie">
      <div className="p-wrap p-pie__row">
        <span>Ascension · Entreno, comidas, peso y pasos en una app. Gratis para atletas.</span>
        <nav aria-label="Enlaces del pie">
          <a href="/demo">Demo</a>
          <a href="/entrenadores">Para entrenadores</a>
          <a href="/privacidad">Privacidad</a>
          <a href="/terminos">Términos</a>
          <a href="https://github.com/RaclosDev/ascension-tracker">Ver el código en GitHub</a>
        </nav>
      </div>
      <p className="p-gigante" aria-hidden="true">
        <span ref={giant}>Ascension</span>
      </p>
    </footer>
  );
}
