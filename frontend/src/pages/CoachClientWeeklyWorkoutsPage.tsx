import { SectionUnavailable } from '@/components/coach/SectionUnavailable';
import { Suspense, useState } from 'react';
import { weekDate } from '../lib/coach/weeks';
import { SegmentedControl } from '../components/ui/segmented-control';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { useParams } from 'react-router-dom';
import { AthleteShell, AthleteShellSkeleton } from '../components/coach/AthleteShell';
import { CoachWorkspace } from '../components/coach/CoachWorkspace';
import { WeeklyWorkoutDetail, WeeklyWorkoutList } from '../components/coach/WeeklyWorkoutList';
import { useCoachCalendarWeek } from '../hooks/useCoachCalendarWeek';
import { QueryErrorNotice } from '../components/QueryErrorNotice';
import { useCoachClient } from '../lib/coach/api';
import { CoachWeekNavigation } from '../components/coach/CoachWeekCalendar';
import { lazyWithRetry } from '../utils/lazyWithRetry';
import { athleteSections } from '../utils/routePreload';

const ClientTraining = lazyWithRetry(athleteSections.training);

export default function CoachClientWeeklyWorkoutsPage() {
  const { workoutId } = useParams();
  return (
    <CoachWorkspace
      className={`coach-student athlete-page${workoutId ? '' : ' coach-workout-calendar-page'}`}
    >
      <WeeklyWorkoutsPage />
    </CoachWorkspace>
  );
}

function WeeklyWorkoutsPage() {
  const { linkId = '', workoutId } = useParams();
  const client = useCoachClient(linkId);
  const calendar = useCoachCalendarWeek();
  const { week, search } = calendar;
  const workoutsPath = `/entrenador/atletas/${encodeURIComponent(linkId)}/entrenos`;
  const link = client.data;
  // One screen each: the week's sessions, the list of all of them, or the totals.
  const [mode, setMode] = useState('week');

  return (
    <>
      {client.isPending ? (
        <AthleteShellSkeleton linkId={linkId} />
      ) : client.isError || !link ? (
        <QueryErrorNotice retry={() => void client.refetch()} pending={client.isFetching} />
      ) : (
        <AthleteShell
          link={link}
          active="entrenos"
          back={
            workoutId ? { to: `${workoutsPath}${search}`, label: 'Volver a la semana' } : undefined
          }
        >
          {!link.permissions.training || link.setup?.services.training === false ? (
            <SectionUnavailable
              to={`/entrenador/atletas/${encodeURIComponent(linkId)}?seccion=progreso`}
            />
          ) : workoutId ? (
            <WeeklyWorkoutDetail linkId={linkId} workoutId={workoutId} />
          ) : (
            <>
              <div className="athlete-bar" data-tour="training-history">
                <SegmentedControl
                  value={mode}
                  onChange={setMode}
                  options={[
                    { value: 'week', label: 'Semana' },
                    { value: 'history', label: 'Historial' },
                    { value: 'stats', label: 'Estadísticas' },
                  ]}
                />
                {mode === 'week' && (
                  <CoachWeekNavigation {...calendar} label="Semana de entrenamientos" />
                )}
              </div>
              {mode === 'week' ? (
                <section
                  className="card coach-weekly-workouts-list ew-week"
                  aria-label={`Entrenamientos de la semana del ${format(parseISO(week), 'd MMM yyyy', { locale: es })}`}
                >
                  <WeeklyWorkoutList
                    key={week}
                    linkId={linkId}
                    week={week}
                    current={week === weekDate()}
                    onOpenWeek={calendar.changeWeek}
                    workoutHref={(id) => `${workoutsPath}/${encodeURIComponent(id)}${search}`}
                  />
                </section>
              ) : (
                <Suspense
                  fallback={
                    <p role="status" className="state-loading">
                      Cargando historial…
                    </p>
                  }
                >
                  <ClientTraining linkId={linkId} view={mode === 'stats' ? 'stats' : 'history'} />
                </Suspense>
              )}
            </>
          )}
        </AthleteShell>
      )}
    </>
  );
}
