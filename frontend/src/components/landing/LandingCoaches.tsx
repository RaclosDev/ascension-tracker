import { Link } from 'react-router-dom';
import { SIGN_UP } from './routes';
import { Reveal } from './portada/reveal';
import { useAuthLinkState } from './authOverlay';
import { planName } from '../../lib/coach/plan';
import { usePublicInfo } from '../../lib/publicInfo';

const TRIAL_PLAN = 'PRO';

// The coaches' prices, in the landing's own style. They come from the backend (app.coach.plans);
// without them the list is left out and only the trial and the contact remain.
export default function LandingCoaches() {
  const { data } = usePublicInfo();
  const authState = useAuthLinkState();
  const plans = data?.plans ?? [];
  const top = plans.reduce((max, p) => Math.max(max, p.maxClients), 0);
  const freeMonths = data && data.annualMonths < 12 ? 12 - data.annualMonths : 0;
  const email = data?.contactEmail;
  return (
    <section id="precios" className="p-sec p-wrap p-precios" aria-labelledby="coaches-title">
      <Reveal as="p" className="p-eyebrow">
        Precio
      </Reveal>
      <Reveal as="h2" id="coaches-title" className="p-display p-h2" delay={80}>
        Pagas por atletas,
        <br />
        <em>no por funciones.</em>
      </Reveal>
      <Reveal as="p" className="p-lead" delay={140}>
        Todos los planes traen el panel entero; solo cambia cuántos atletas llevas. Tus atletas usan
        la app gratis: solo pagas tú.
      </Reveal>

      {plans.length > 0 && (
        <Reveal as="ul" className="p-plans" delay={120} aria-label="Planes para entrenadores">
          {plans.map((p) => (
            <li key={p.id} className={p.id === TRIAL_PLAN ? 'is-trial' : undefined}>
              <div className="p-plans__top">
                <h3 className="p-plans__name">{planName(p.id)}</h3>
                {p.id === TRIAL_PLAN && <span className="p-pill p-pill--acc">En la prueba</span>}
              </div>
              <p className="p-plans__price">
                {p.monthlyPriceEur === 0 ? '0 €' : `${p.monthlyPriceEur} €`}
                <small>/mes</small>
              </p>
              <p className="p-plans__who">
                Hasta <b>{p.maxClients}</b> {p.maxClients === 1 ? 'atleta' : 'atletas'}
              </p>
            </li>
          ))}
        </Reveal>
      )}
      <p className="p-plans-note">
        Prueba el plan Pro 14 días gratis, sin tarjeta. Al acabar pasas al plan Gratis: tus atletas
        y sus datos siguen ahí, pero no puedes invitar a más hasta elegir plan.
        {plans.length > 0 && freeMonths > 0 && (
          <span>
            {' '}
            Pagando el año entero,{' '}
            {freeMonths === 1 ? 'un mes gratis' : `${freeMonths} meses gratis`}.
          </span>
        )}
      </p>

      <Reveal className="p-medida" delay={160}>
        <div>
          <h3>
            {top > 0
              ? `¿Más de ${top} atletas o un plan a medida?`
              : '¿Necesitas un plan a medida?'}
          </h3>
          <p>
            Gimnasios, equipos de entrenadores o cualquier duda:{' '}
            {email ? (
              <>
                escríbenos a <a href={`mailto:${email}`}>{email}</a> o, con tu cuenta, desde Modo
                entrenador › Suscripción.
              </>
            ) : (
              <>entra con tu cuenta y escríbenos desde Modo entrenador › Suscripción.</>
            )}{' '}
            Te respondemos por email.
          </p>
        </div>
        {email ? (
          <a href={`mailto:${email}`} className="p-btn p-btn--lg">
            Escríbenos
          </a>
        ) : (
          <Link to={SIGN_UP} state={authState} className="p-btn p-btn--lg">
            Crear cuenta y escribirnos
          </Link>
        )}
      </Reveal>
    </section>
  );
}
