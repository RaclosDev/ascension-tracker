import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import SiteHeader from './SiteHeader';
import Wall from './portada/wall';
import './landing.css';
import './portada/portada.css';
import './access.css';

/**
 * The page around an access card (/login, a new password, confirming the email): the landing's
 * header and its wall of cards behind it, the same for every door into the app.
 */
export default function AccessPage({
  back = '/',
  children,
}: {
  /** Where «← Volver» leads. */
  back?: string;
  children: ReactNode;
}) {
  return (
    <div className="landing portada p-acceso-page">
      <SiteHeader>
        <Link to={back} className="fam-navlink">
          ← Volver
        </Link>
      </SiteHeader>
      <main className="p-acceso">
        <Wall audience="athlete" />
        {/* .fam for the family pieces inside (Google's button); .portada keeps its colours. */}
        <div className="p-acceso__card fam portada">{children}</div>
      </main>
    </div>
  );
}
