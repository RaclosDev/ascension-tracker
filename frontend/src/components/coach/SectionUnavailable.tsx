import { Link } from 'react-router-dom';
import { who } from '@/lib/coach/who';

/** A section of the file the coach cannot open: why, and somewhere useful to go. */
export function SectionUnavailable({
  known = true,
  to,
  off,
}: {
  known?: boolean;
  to: string;
  /** A tool of the coach's own that is switched off: its name and where to turn it on. */
  off?: { name: string; to: string };
}) {
  if (off)
    return (
      <section className="card athlete-unavailable">
        <h2>{off.name} desactivado</h2>
        <Link to={off.to} className="btn btn-primary mt-3">
          Activar
        </Link>
      </section>
    );
  return (
    <section className="card athlete-unavailable">
      <h2>{known ? 'Sección no disponible' : 'Esta sección no existe'}</h2>
      <p>
        {known
          ? `Tu ${who.one} no comparte estos datos.`
          : 'El enlace apunta a una sección que ya no está en la ficha.'}
      </p>
      <Link to={to} className="btn btn-secondary mt-3">
        Ir a progreso
      </Link>
    </section>
  );
}
