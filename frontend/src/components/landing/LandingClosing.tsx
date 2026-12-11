import { Link } from 'react-router-dom';
import { SIGN_UP } from './routes';

// The last word before the footer: one invitation, the two ways in.
export default function LandingClosing() {
  return (
    <section className="fam-container" aria-labelledby="closing-title">
      <div className="landing-closing">
        <img
          src="/icon-512.png"
          alt=""
          width="512"
          height="512"
          loading="lazy"
          className="landing-closing__icon"
        />
        <h2 id="closing-title">Empieza a apuntar hoy</h2>
        <p>Crea tu cuenta gratis o prueba la demo sin registrarte.</p>
        <div className="fam-cta-row">
          <Link to={SIGN_UP} className="fam-btn fam-btn--ink fam-btn--lg">
            Crear mi cuenta
          </Link>
          <a href="/demo" className="fam-btn fam-btn--lg">
            Probar la demo
          </a>
        </div>
      </div>
    </section>
  );
}
