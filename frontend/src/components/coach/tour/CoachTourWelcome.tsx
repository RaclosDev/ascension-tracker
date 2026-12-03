import { useState } from 'react';
import { isCoachTourFrame } from './frame';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../../context/AuthContext';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '../../ui/dialog';
import { readTourProgress, saveTourProgress } from './progress';
import { TOUR_ROUTES, type TourRoute } from './steps';
import { SPECIALTIES, type Specialty } from '@/lib/coach/terms';
import {
  useProfessionalSettings,
  useSaveProfessionalSettings,
} from '@/lib/coach/professionalSettings';

/** The tour that tells each specialty what it does every week. */
const ROUTE_OF: Record<Specialty, TourRoute> = {
  STRENGTH: 'fuerza',
  NUTRITION: 'nutricion',
  WEIGHT_LOSS: 'peso',
  GENERAL: 'completo',
};

export default function CoachTourWelcome() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  if (!user?.email || isCoachTourFrame() || pathname.startsWith('/entrenador/guia')) return null;
  return <Welcome key={user.email} account={user.email} />;
}

/**
 * The first visit asks one thing, what the coach does: it hides the tools they will not use and
 * picks the tour that fits. A coach who already said it, or closed this once, is not asked again.
 */
function Welcome({ account }: { account: string }) {
  const settings = useProfessionalSettings();
  const save = useSaveProfessionalSettings();
  const [closed, setClosed] = useState(() => readTourProgress(account) !== null);
  const [chosen, setChosen] = useState<Specialty | null>(null);
  const navigate = useNavigate();
  const asking = settings.isSuccess && !settings.data.specialty && !closed;
  const open = asking || chosen !== null;

  function dismiss() {
    saveTourProgress(account, { status: 'dismissed', step: 0 });
    setClosed(true);
    setChosen(null);
  }
  function choose(specialty: Specialty) {
    if (!settings.data) return;
    const services = SPECIALTIES.find((s) => s.value === specialty)!.services;
    save.mutate({ ...settings.data, specialty, services });
    setChosen(specialty);
  }
  function startTour(route: TourRoute) {
    saveTourProgress(account, { status: 'started', step: 0, route });
    setClosed(true);
    setChosen(null);
    navigate('/entrenador/guia/recorrido');
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) dismiss();
      }}
    >
      <DialogContent>
        {chosen === null ? (
          <>
            <DialogTitle>¿A qué te dedicas?</DialogTitle>
            <DialogDescription>
              Te enseñamos solo lo que vas a usar. Puedes cambiarlo cuando quieras en Ajustes ›
              Perfil.
            </DialogDescription>
            <div className="grid gap-2">
              {SPECIALTIES.map((s) => (
                <button
                  key={s.value}
                  type="button"
                  className="btn btn-secondary"
                  disabled={save.isPending}
                  onClick={() => choose(s.value)}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <button type="button" className="btn btn-secondary" onClick={dismiss}>
              Ahora no
            </button>
          </>
        ) : (
          <>
            <DialogTitle>Listo</DialogTitle>
            <DialogDescription>
              {save.isError
                ? 'No se pudo guardar. Elígelo en Ajustes › Perfil.'
                : `¿Te enseñamos en ${TOUR_ROUTES[ROUTE_OF[chosen]].ids.length} pasos lo que harás cada semana? Es una demo con datos de ejemplo: no toca los tuyos.`}
            </DialogDescription>
            <div className="grid gap-2">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => startTour(ROUTE_OF[chosen])}
              >
                Ver el recorrido
              </button>
              <button type="button" className="btn btn-secondary" onClick={dismiss}>
                Empezar ya
              </button>
            </div>
            <p className="text-sm text-muted-foreground">
              Podrás hacerlo cuando quieras desde la pestaña Tour.
            </p>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
