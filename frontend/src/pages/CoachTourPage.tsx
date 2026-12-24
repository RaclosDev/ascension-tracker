import { useNavigate } from 'react-router-dom';
import { Play, RotateCcw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { CoachPageHeader, CoachWorkspace } from '../components/coach/CoachWorkspace';
import { TOUR_ROUTES, tourSteps, type TourRoute } from '../components/coach/tour/steps';
import { readTourProgress, saveTourProgress } from '../components/coach/tour/progress';
import '../styles/coach-tour.css';

export default function CoachTourPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const progress = user ? readTourProgress(user.email) : null;
  const start = (step: number, route: TourRoute = progress?.route ?? 'completo') => {
    if (!user) return;
    saveTourProgress(user.email, { status: 'started', step, route });
    navigate('/entrenador/guia/recorrido');
  };
  // The same steps the tour will run here: a narrow window has fewer.
  const width = window.innerWidth;
  const steps = tourSteps('completo', width);
  const chapters = steps.filter(
    (step, index, all) => index === 0 || all[index - 1].chapter !== step.chapter,
  );
  return (
    <CoachWorkspace>
      <CoachPageHeader title="Tour del entrenador" />
      <section className="card coach-tour-intro">
        <h2>De la invitación a la semana publicada</h2>
        <p>Con una cuenta de ejemplo: nada toca la tuya. Unos 15 minutos.</p>
        <p className="coach-tour-phone-note">Mejor en un ordenador.</p>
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
              <strong>{TOUR_ROUTES[route].label}</strong>
              <span>{tourSteps(route, width).length} pasos</span>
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
              onClick={() => start(steps.indexOf(step), 'completo')}
            >
              {step.chapter}
            </button>
          ))}
        </div>
      </section>
    </CoachWorkspace>
  );
}
