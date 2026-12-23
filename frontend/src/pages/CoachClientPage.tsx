import { SectionUnavailable } from '@/components/coach/SectionUnavailable';
import '../styles/coach-quick-view.css';
import { useProfessionalSettings } from '../lib/coach/professionalSettings';
import { Suspense, useEffect } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import {
  apiErrorMessage,
  isGone,
  personName,
  useCoachClient,
  type CoachClient,
} from '../lib/coach/api';
import {
  AthleteShell,
  AthleteShellSkeleton,
  useAthleteLinks,
  useAthleteViews,
} from '../components/coach/AthleteShell';
import { ClientManagement } from '../components/coach/ClientManagement';
import { CheckinsSection } from '../components/coach/CheckinsSection';
import { SectionSkeleton } from '../components/coach/SectionSkeleton';
import { QueryErrorNotice } from '../components/QueryErrorNotice';
import { lazyWithRetry } from '../utils/lazyWithRetry';
import '../styles/coach-workspace.css';
import '../styles/coach-primitives.css';
import '../styles/coach-student.css';
import { who } from '@/lib/coach/who';

const ClientProgress = lazyWithRetry(() => import('../components/coach/ClientProgress'));
const ClientMetrics = lazyWithRetry(() => import('../components/coach/ClientMetrics'));
const ClientPrograms = lazyWithRetry(() => import('../components/coach/ClientPrograms'));
const ClientNutrition = lazyWithRetry(() => import('../components/coach/ClientNutrition'));
const ClientPowerlifting = lazyWithRetry(() => import('../components/coach/ClientPowerlifting'));
const ClientWeek = lazyWithRetry(() => import('../components/coach/ClientWeek'));

/** The section a file opens on: its code travels with the athlete's data and not after them. */
const preloadWeek = () => {
  if (!window.location.search.includes('seccion='))
    void import('../components/coach/ClientWeek').catch(() => {});
};

export default function CoachClientPage() {
  const { linkId = '' } = useParams();
  const clients = useCoachClient(linkId);
  const link = clients.data;
  const { back } = useAthleteLinks(linkId);
  useEffect(preloadWeek, []);

  return (
    <div className="coach-page coach-workspace coach-student athlete-page">
      {link ? (
        <AthleteSections link={link} />
      ) : clients.isPending ? (
        // The file's own frame while it loads: rail on the left, section on the right, so
        // nothing jumps sideways when the athlete arrives.
        <AthleteShellSkeleton linkId={linkId} />
      ) : (
        <>
          <Link to={back.to} className="coach-back-link">
            <ArrowLeft size={16} aria-hidden />
            {back.label}
          </Link>
          {clients.isError && !isGone(clients.error) ? (
            <section className="card">
              <h1>Ficha no disponible</h1>
              <p>{apiErrorMessage(clients.error, `No se pudo cargar la ficha del ${who.one}.`)}</p>
              <QueryErrorNotice retry={() => void clients.refetch()} pending={clients.isFetching} />
            </section>
          ) : (
            <section className="card">
              <h1>{who.One} no disponible</h1>
              <p>Este {who.one} ya no está vinculado contigo o no tienes acceso a su ficha.</p>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function AthleteSections({ link }: { link: CoachClient }) {
  const { linkId } = link;
  const [params] = useSearchParams();
  const { sectionHref, recordHref, viewHref } = useAthleteLinks(linkId);
  const views = useAthleteViews(link);
  // Planning is where a coach spends the time; the summary covers athletes without that permission.
  // A nutrition coach lands on the food and never on a training plan; a weight-loss coach on the
  // progress (weight, steps, kcal); anyone else on the planning.
  const specialty = useProfessionalSettings().data?.specialty;
  const order =
    specialty === 'NUTRITION'
      ? ['nutricion', 'progreso']
      : specialty === 'WEIGHT_LOSS'
        ? ['progreso', 'nutricion', 'semana']
        : ['semana', 'nutricion', 'progreso'];
  const asked =
    params.get('seccion') ?? order.find((id) => views.has(id) && !views.locked(id)) ?? 'progreso';
  // The summary now opens inside Progreso; old links keep working.
  const section = asked === 'resumen' ? 'metricas' : asked;
  const open = (id: string) => section === id && views.has(id) && !views.locked(id);
  // Entrenos hechos y los registros tienen ruta propia; un ?seccion= a ellos no debe quedar en blanco.
  if (viewHref(section) !== sectionHref(section))
    return <Navigate to={viewHref(section)} replace />;

  return (
    <AthleteShell link={link} active={section}>
      <div className="coach-client-content" key={`${linkId}:${section}`}>
        <Suspense fallback={<SectionSkeleton />}>
          {open('semana') && <ClientWeek link={link} />}
          {open('entrenamiento') && (
            <ClientPrograms linkId={linkId} canAssign={link.permissions.editTraining} />
          )}
          {(open('nutricion') || open('pauta')) && (
            <ClientNutrition
              linkId={linkId}
              view={section === 'pauta' ? 'pauta' : 'diario'}
              canEditPlan={link.permissions.editNutrition}
            />
          )}
          {open('powerlifting') && (
            <ClientPowerlifting linkId={linkId} canEdit={link.permissions.editTraining} />
          )}
          {open('progreso') && <ClientProgress link={link} recordHref={recordHref} />}
          {open('metricas') && (
            <ClientMetrics link={link} sectionHref={sectionHref} recordHref={recordHref} />
          )}
          {open('revisiones') && <CheckinsSection key={link.linkId} link={link} />}
          {open('gestion') && <ClientManagement link={link} />}
          {views.locked(section) && (
            <section className="card athlete-locked">
              <h2>{personName(link.client)} aún no comparte su nutrición contigo</h2>
              <p>
                El servicio de nutrición está contratado, pero falta su permiso. Se concede desde su
                aplicación, en Ajustes → Entrenador, marcando «Nutrición» y «Pautar nutrición». En
                cuanto lo haga, aquí verás su pauta y sus comidas registradas.
              </p>
              <Link to={sectionHref('gestion')} className="btn btn-secondary mt-3">
                Ver servicios y permisos
              </Link>
            </section>
          )}
          {!views.has(section) && (
            <SectionUnavailable
              known={views.known(section)}
              to={sectionHref('progreso')}
              off={
                section === 'powerlifting' && link.permissions.training
                  ? { name: 'Powerlifting', to: sectionHref('gestion') }
                  : undefined
              }
            />
          )}
        </Suspense>
      </div>
    </AthleteShell>
  );
}
