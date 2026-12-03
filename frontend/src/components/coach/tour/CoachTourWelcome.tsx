import { useState } from 'react';
import { isCoachTourFrame } from './frame';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../../context/AuthContext';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '../../ui/dialog';
import { readTourProgress, saveTourProgress } from './progress';
import { TOUR_ROUTES, type TourRoute } from './steps';
import { who } from '@/lib/coach/who';

export default function CoachTourWelcome() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  if (!user?.email || isCoachTourFrame() || pathname.startsWith('/entrenador/guia')) return null;
  return <Welcome key={user.email} account={user.email} />;
}

function Welcome({ account }: { account: string }) {
  const [open, setOpen] = useState(() => !readTourProgress(account));
  const navigate = useNavigate();
  function dismiss() {
    saveTourProgress(account, { status: 'dismissed', step: 0 });
    setOpen(false);
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) dismiss();
      }}
    >
      <DialogContent>
        <DialogTitle>Conoce tu espacio de entrenador</DialogTitle>
        <DialogDescription>
          Recorre las pantallas con Lucía, una {who.one} de ejemplo. Iremos abriendo las pestañas y
          señalando dónde revisar su feedback, preparar la semana y comprobar cómo la recibe.
        </DialogDescription>
        <p className="text-sm text-muted-foreground">
          No necesitas tener {who.many}. La demo no modifica tus datos.
        </p>
        <p className="text-sm">Elige el recorrido que encaja con tu trabajo:</p>
        <div className="grid gap-2">
          {(Object.keys(TOUR_ROUTES) as TourRoute[]).map((route, i) => (
            <button
              key={route}
              className={`btn ${i === 0 ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => {
                saveTourProgress(account, { status: 'started', step: 0, route });
                setOpen(false);
                navigate('/entrenador/guia/recorrido');
              }}
            >
              {TOUR_ROUTES[route].label} · {TOUR_ROUTES[route].ids.length} pasos
            </button>
          ))}
        </div>
        <button className="btn btn-secondary" onClick={dismiss}>
          Ahora no
        </button>
        <p className="text-sm text-muted-foreground">
          Podrás repetirlo o continuarlo desde la pestaña Tour.
        </p>
      </DialogContent>
    </Dialog>
  );
}
