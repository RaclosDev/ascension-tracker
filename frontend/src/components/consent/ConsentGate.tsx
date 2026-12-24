import { useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ShieldCheck } from 'lucide-react';
import {
  needsConsentScreen,
  savedConsents,
  useConsents,
  useSaveConsents,
} from '../../lib/consents';
import { apiErrorMessage } from '../../lib/coach/api';
import { LEGAL_DOCS } from '../../lib/legal/docs';
import '../../styles/consent.css';
import { PageLoader } from '../PageLoader';
import { QueryErrorNotice } from '../QueryErrorNotice';
import { isUnavailable } from '@/lib/workout/api';

/**
 * Blocks the app until the user accepts the current terms and privacy policy and answers the
 * health-data and AI questions. The legal pages stay reachable so they can be read first.
 */
export function ConsentGate({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const isLegalPage = LEGAL_DOCS.some((doc) => pathname === `/${doc}`);
  const consents = useConsents(!isLegalPage);
  const [saved] = useState(savedConsents);
  // Un refresco fallido no borra lo que ya se sabía: la app no se tapa por un corte de red.
  const status = consents.data ?? saved;

  if (isLegalPage) return <>{children}</>;
  const offline = !consents.isError && isUnavailable(consents);
  if (!status && consents.isPending && !offline) return <PageLoader />;
  if (!status || (offline && needsConsentScreen(status))) {
    return (
      <main className="p-6">
        <QueryErrorNotice retry={consents.refetch} pending={consents.isFetching} />
      </main>
    );
  }
  if (needsConsentScreen(status)) {
    // Con lo guardado no se pregunta nada: puede que ya haya contestado en otro dispositivo.
    if (consents.isPending) return <PageLoader />;
    return <ConsentScreen updated={Object.keys(status.consents).length > 0} />;
  }
  return <>{children}</>;
}

function ConsentScreen({ updated }: { updated: boolean }) {
  const save = useSaveConsents();
  const [terms, setTerms] = useState(false);
  const [health, setHealth] = useState(false);
  const [ai, setAi] = useState(false);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!terms) return;
    save.mutate(
      [
        { kind: 'TERMS', granted: true },
        { kind: 'PRIVACY', granted: true },
        { kind: 'HEALTH_DATA', granted: health },
        { kind: 'AI_HEALTH', granted: ai },
      ],
      {
        onError: (err) =>
          toast.error(apiErrorMessage(err, 'No se pudo guardar. Inténtalo de nuevo.')),
      },
    );
  };

  return (
    <main
      className="flex items-center justify-center p-4"
      style={{ minHeight: '100dvh', background: 'var(--bg-primary)' }}
    >
      <form onSubmit={submit} className="card consent-card" aria-labelledby="consent-title">
        <div className="consent-head">
          <ShieldCheck size={24} aria-hidden="true" />
          <h1 id="consent-title">{updated ? 'Textos legales nuevos' : 'Antes de empezar'}</h1>
        </div>

        <div className="switch-list consent-list">
          <label className="switch-row">
            <input
              type="checkbox"
              className="switch"
              checked={terms}
              onChange={(e) => setTerms(e.target.checked)}
            />
            <span>
              <strong>Términos y privacidad</strong>
              <small>
                He leído y acepto los{' '}
                <a href="/terminos" target="_blank" rel="noopener noreferrer">
                  términos de uso
                </a>{' '}
                y la{' '}
                <a href="/privacidad" target="_blank" rel="noopener noreferrer">
                  política de privacidad
                </a>
                . Obligatorio.
              </small>
            </span>
          </label>

          <label className="switch-row">
            <input
              type="checkbox"
              className="switch"
              checked={health}
              onChange={(e) => setHealth(e.target.checked)}
            />
            <span>
              <strong>Datos de salud</strong>
              <small>
                Doy mi consentimiento explícito para que se guarden mis datos de salud (peso, fotos
                de progreso, alimentación y seguimientos) y, si lo decido, se compartan con mi
                entrenador. Sin él, solo entrenos y pasos.
              </small>
            </span>
          </label>

          <label className="switch-row">
            <input
              type="checkbox"
              className="switch"
              checked={ai}
              onChange={(e) => setAi(e.target.checked)}
            />
            <span>
              <strong>IA para tus comidas</strong>
              <small>
                Acepto que las fotos y descripciones de mis comidas se envíen a la IA de Google
                (Gemini) para calcular su valor nutricional. Opcional.
              </small>
            </span>
          </label>
        </div>

        <button type="submit" className="btn btn-primary" disabled={!terms || save.isPending}>
          {save.isPending ? 'Guardando…' : 'Continuar'}
        </button>
        <p className="consent-note">Puedes cambiarlo en Ajustes &gt; Datos y cuenta.</p>
      </form>
    </main>
  );
}
