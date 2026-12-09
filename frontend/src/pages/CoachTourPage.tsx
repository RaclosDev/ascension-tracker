import { useNavigate } from 'react-router-dom';
import { Play, RotateCcw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { CoachPageHeader, CoachWorkspace } from '../components/coach/CoachWorkspace';
import {
  COACH_TOUR_STEPS,
  TOUR_ROUTES,
  tourSteps,
  type TourRoute,
} from '../components/coach/tour/steps';
import { readTourProgress, saveTourProgress } from '../components/coach/tour/progress';
import '../styles/coach-tour.css';
import { who } from '@/lib/coach/who';

export default function CoachTourPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const progress = user ? readTourProgress(user.email) : null;
  const start = (step: number, route: TourRoute = progress?.route ?? 'completo') => {
    if (!user) return;
    saveTourProgress(user.email, { status: 'started', step, route });
    navigate('/entrenador/guia/recorrido');
  };
  const chapters = COACH_TOUR_STEPS.filter(
    (step, index, all) => index === 0 || all[index - 1].chapter !== step.chapter,
  );
  return (
    <CoachWorkspace>
      <CoachPageHeader
        title="Tour del entrenador"
        description="Aprende a manejar la aplicación usándola: una cuenta de ejemplo y una guía que te dice qué pulsar en cada paso."
      />
      <section className="card coach-tour-intro">
        <h2>De la invitación a la semana publicada</h2>
        <p>
          Invitas a alguien, entras en la ficha de Lucía, revisas su semana, preparas y publicas la
          siguiente, respondes su seguimiento y pasas por su progreso, su nutrición, tu biblioteca y
          tus ajustes. Todo lo haces tú, sobre la aplicación real.
        </p>
        <p>
          La cuenta de ejemplo trae tres {who.many} y lo que hagas en ella no toca la tuya. Son unos
          15 minutos; puedes salir cuando quieras y seguir después donde lo dejaste.
        </p>
        <p className="coach-tour-phone-note">
          La guía está pensada para ordenador. En el móvil se salta los pasos del editor de la
          semana, que necesita pantalla grande: hazla en un ordenador para verla entera.
        </p>
        <div className="coach-tour-actions">
          {progress?.status === 'started' && progress.step > 0 && (
            <button className="btn btn-primary" onClick={() => start(progress.step)}>
              Continuar tour · paso {progress.step + 1}
            </button>
          )}
          <button
            className={`btn ${progress?.status === 'started' && progress.step > 0 ? 'btn-secondary' : 'btn-primary'}`}
            onClick={() => start(0)}
          >
            {progress ? <RotateCcw size={18} aria-hidden /> : <Play size={18} aria-hidden />}
            {progress ? 'Repetir tour desde el principio' : 'Empezar tour'}
          </button>
        </div>
      </section>
      <section aria-labelledby="tour-routes">
        <h2 id="tour-routes">Un tour corto según lo que haces</h2>
        <div className="coach-tour-chapters">
          {(Object.keys(TOUR_ROUTES) as TourRoute[]).map((route) => (
            <button className="card" key={route} onClick={() => start(0, route)}>
              <strong>
                {TOUR_ROUTES[route].label} · {tourSteps(route).length} pasos
              </strong>
              <span>{TOUR_ROUTES[route].description}</span>
            </button>
          ))}
        </div>
      </section>
      <section aria-labelledby="tour-chapters">
        <h2 id="tour-chapters">Ir directamente a una parte</h2>
        <div className="coach-tour-parts">
          {chapters.map((step) => (
            <button
              className="btn btn-secondary"
              key={step.id}
              onClick={() => start(COACH_TOUR_STEPS.indexOf(step), 'completo')}
            >
              <strong>{step.chapter}</strong>
              <span>{step.title}</span>
            </button>
          ))}
        </div>
      </section>
    </CoachWorkspace>
  );
}
