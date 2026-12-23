import { Link } from 'react-router-dom';
import { CONTACT, LEGAL_TEXTS, type LegalDoc } from '../lib/legal/texts';
import { usePageTitle } from '../hooks/usePageTitle';
import { usePublicInfo } from '../lib/publicInfo';
import SiteHeader from '../components/landing/SiteHeader';
import '../components/landing/landing.css';
import '../components/landing/portada/portada.css';

const OTHERS: { doc: LegalDoc; label: string }[] = [
  { doc: 'privacidad', label: 'Privacidad' },
  { doc: 'terminos', label: 'Términos de uso' },
  { doc: 'terminos-entrenadores', label: 'Condiciones para entrenadores' },
];

/** A public legal text; readable signed in or out. */
export default function LegalPage({
  doc,
  framed = false,
}: {
  doc: LegalDoc;
  /** Opened from the public site: it brings the site's header, as the app's is not there. */
  framed?: boolean;
}) {
  const text = LEGAL_TEXTS[doc];
  usePageTitle(text.title);
  const email = usePublicInfo().data?.contactEmail ?? null;
  const page = (
    <div className="legal max-w-3xl mx-auto px-4 pt-2 pb-12 sm:pt-4">
      <header className="mb-6">
        <h1>{text.title}</h1>
        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          Versión {text.version}
        </p>
      </header>
      <p role="note" className="card mb-6 text-sm">
        Borrador pendiente de revisión legal. Los datos entre corchetes se completarán antes de
        publicarlo de forma definitiva.
      </p>
      <div className="flex flex-col gap-6">
        {text.sections.map((section) => (
          <section key={section.title}>
            <h2 className="text-lg font-bold text-white mb-2">{section.title}</h2>
            {section.paragraphs.map((p) => (
              <p
                key={p}
                className="mb-2 leading-relaxed"
                style={{ color: 'var(--text-secondary)' }}
              >
                <WithContact text={p} email={email} />
              </p>
            ))}
          </section>
        ))}
      </div>
      <nav aria-label="Textos legales" className="mt-10 flex flex-wrap gap-4 text-sm">
        {OTHERS.filter((o) => o.doc !== doc).map((o) => (
          <Link key={o.doc} to={`/${o.doc}`} className="underline">
            {o.label}
          </Link>
        ))}
        <Link to="/" className="underline">
          Volver a Ascension
        </Link>
      </nav>
    </div>
  );
  if (!framed) return page;
  return (
    <div className="landing portada">
      <SiteHeader>
        <Link to="/" className="fam-navlink">
          ← Volver
        </Link>
      </SiteHeader>
      <main>{page}</main>
    </div>
  );
}

/** Swaps the contact placeholder for a mailto link, or for the in-app form when no email is set. */
function WithContact({ text, email }: { text: string; email: string | null }) {
  const at = text.indexOf(CONTACT);
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      {email ? (
        <a href={`mailto:${email}`} className="underline">
          {email}
        </a>
      ) : (
        'través del formulario de contacto de la app'
      )}
      {text.slice(at + CONTACT.length)}
    </>
  );
}
