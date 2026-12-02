import { Link, useLocation } from 'react-router-dom';
import { usePageTitle } from '../hooks/usePageTitle';

/**
 * An address that leads nowhere says so, instead of dropping the person on the home page as if
 * nothing had happened. A coach goes back to their panel; anyone else, to their day.
 */
export default function NotFoundPage() {
  usePageTitle('Página no encontrada');
  const { pathname } = useLocation();
  const coach = pathname.startsWith('/entrenador');
  return (
    <section className="card not-found" aria-labelledby="not-found-title">
      <h1 id="not-found-title">Esta página no existe</h1>
      <p>
        La dirección <code>{pathname}</code> no lleva a ningún sitio: puede que esté mal escrita o
        que lo que enlazaba ya no esté.
      </p>
      <Link className="btn btn-primary" to={coach ? '/entrenador' : '/dashboard'}>
        {coach ? 'Ir al panel del entrenador' : 'Ir a Inicio'}
      </Link>
    </section>
  );
}
