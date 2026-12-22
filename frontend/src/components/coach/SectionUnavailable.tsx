import { Link } from 'react-router-dom';
import { who } from '@/lib/coach/who';

/** A section of the file the coach cannot open: why, and somewhere useful to go. */
export function SectionUnavailable({ known = true, to }: { known?: boolean; to: string }) {
  return (
    <section className="card athlete-unavailable">
      <h2>{known ? 'Sección no disponible' : 'Esta sección no existe'}</h2>
      <p>
        {known
          ? `Tu ${who.one} no comparte estos datos o el servicio no está acordado.`
          : 'El enlace apunta a una sección que ya no está en la ficha.'}
      </p>
      <Link to={to} className="btn btn-secondary mt-3">
        Ir a progreso
      </Link>
    </section>
  );
}
