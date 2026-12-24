import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { useParams } from 'react-router-dom';
import {
  AthleteShell,
  AthleteShellSkeleton,
  useAthleteLinks,
} from '../components/coach/AthleteShell';
import { CoachWorkspace } from '../components/coach/CoachWorkspace';
import { CoachWeekNavigation } from '../components/coach/CoachWeekCalendar';
import { RegisterWeek } from '../components/coach/RegisterWeek';
import { useCoachCalendarWeek } from '../hooks/useCoachCalendarWeek';
import { useCoachClient } from '../lib/coach/api';
import { shiftWeek } from '../lib/coach/weeks';
import { QueryErrorNotice } from '../components/QueryErrorNotice';

export default function CoachClientRegisterPage() {
  const { linkId = '' } = useParams();
  const client = useCoachClient(linkId);
  const calendar = useCoachCalendarWeek();
  const { sectionHref } = useAthleteLinks(linkId);
  return (
    <CoachWorkspace className="coach-student athlete-page coach-workout-calendar-page coach-register-page">
      {client.isLoading ? (
        <AthleteShellSkeleton linkId={linkId} />
      ) : client.isError || !client.data ? (
        <QueryErrorNotice retry={client.refetch} pending={client.isFetching} />
      ) : (
        <AthleteShell
          link={client.data}
          active="registro"
          back={{ to: sectionHref('progreso'), label: 'Volver a tracking semanal' }}
        >
          <CoachWeekNavigation {...calendar} label="Semanas del registro" />
          <section
            className="coach-weekly-workouts-list"
            aria-label={`Semana del ${format(parseISO(calendar.week), 'd MMM yyyy', { locale: es })}`}
          >
            <RegisterWeek
              key={calendar.week}
              client={client.data}
              week={calendar.week}
              since={calendar.week}
              until={shiftWeek(calendar.week, 1)}
              search={calendar.search}
            />
          </section>
        </AthleteShell>
      )}
    </CoachWorkspace>
  );
}
