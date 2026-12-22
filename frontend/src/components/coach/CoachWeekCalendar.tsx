import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import type { ReactNode } from 'react';
import { WeekNav } from './WeekNav';
import { addDaysToDateString, getLocalDateString } from '../../utils/dateHelper';
import '../../styles/coach-quick-view.css';

export function CoachWeekNavigation({
  week,
  currentWeek,
  changeWeek,
  label,
}: {
  week: string;
  currentWeek: string;
  changeWeek: (week: string) => void;
  label: string;
}) {
  return <WeekNav week={week} max={currentWeek} onChange={changeWeek} label={label} />;
}

export function CoachWeekGrid({
  week,
  renderDay,
}: {
  week: string;
  renderDay: (date: string, index: number) => ReactNode;
}) {
  const today = getLocalDateString();
  return (
    <ol className="coach-workout-calendar">
      {Array.from({ length: 7 }, (_, index) => {
        const date = addDaysToDateString(week, index);
        return (
          <li key={date} className="coach-workout-calendar-day">
            <h2>
              <time dateTime={date}>{format(parseISO(date), 'EEEE d', { locale: es })}</time>
              {date === today && <span>Hoy</span>}
            </h2>
            {renderDay(date, index) ?? <p className="coach-workout-calendar-empty">—</p>}
          </li>
        );
      })}
    </ol>
  );
}
