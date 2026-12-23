import { Link, useLocation } from 'react-router-dom';
import { usePageTitle } from '../../hooks/usePageTitle';
import SiteHeader from './SiteHeader';
import './landing.css';
import './portada/portada.css';

/** An address that leads nowhere, for someone who has not signed in. */
export default function PublicNotFound() {
  usePageTitle('Página no encontrada');
  const { pathname } = useLocation();
  return (
    <div className="landing portada">
      <SiteHeader>
        <Link to="/login" className="p-btn p-btn--ink fam-entrar">
          Entrar
        </Link>
      </SiteHeader>
      <main>
        <div className="p-nowhere">
          <h1 className="p-display p-h2">Esta página no existe</h1>
          <p className="p-lead">
            La dirección <code>{pathname}</code> no lleva a ningún sitio.
          </p>
          <Link to="/" className="p-btn p-btn--lg">
            Ir al inicio
          </Link>
        </div>
      </main>
    </div>
  );
}
