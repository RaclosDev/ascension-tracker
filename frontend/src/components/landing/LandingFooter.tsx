import Wordmark from './Wordmark';

// The foot of the landing, the same as in the other three apps: brand on the left, links on the right.
export default function LandingFooter() {
  return (
    <footer className="fam-container fam-footer p-pie">
      <span className="fam-brand">
        <Wordmark />
      </span>
      <nav className="fam-footer__links" aria-label="Enlaces del pie">
        <span>Entreno, comidas, peso y pasos. Gratis para atletas.</span>
        <a className="fam-link" href="/demo">
          Demo
        </a>
        <a className="fam-link" href="/entrenadores">
          Para entrenadores
        </a>
        <a className="fam-link" href="/privacidad">
          Privacidad
        </a>
        <a className="fam-link" href="/terminos">
          Términos
        </a>
      </nav>
    </footer>
  );
}
