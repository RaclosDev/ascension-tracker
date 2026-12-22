import { useState, type CSSProperties } from 'react';
import { addMonths, eachDayOfInterval, endOfMonth, format, getDay, startOfMonth } from 'date-fns';
import { es } from 'date-fns/locale';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { capitalizeFirst, getLocalDateString } from '../../utils/dateHelper';
import './activity-calendar.css';

const levels = [0.25, 0.5, 0.82, 1];

interface ActivityCalendarProps {
  values: ReadonlyMap<string, number>;
  formatValue: (value: number) => string;
  showIntensity?: boolean;
  selectedDate?: string;
  onSelect?: (date: string) => void;
  /** Told the last day it can show of the month just turned to, so what is picked is always in sight. */
  onMonth?: (date: string) => void;
  /** Writes each day's figure in its cell, one month at a time, instead of only tinting it. */
  cellText?: (value: number) => string;
}

export function ActivityCalendar({
  values,
  formatValue,
  showIntensity = true,
  selectedDate,
  onSelect,
  onMonth,
  cellText,
}: ActivityCalendarProps) {
  const today = new Date();
  const todayKey = getLocalDateString(today);
  const [month, setMonth] = useState(() => {
    const initial =
      selectedDate && selectedDate < todayKey ? new Date(`${selectedDate}T00:00:00`) : today;
    return startOfMonth(initial);
  });
  const turn = (step: 1 | -1) => {
    const next = addMonths(month, step);
    setMonth(next);
    const last = getLocalDateString(endOfMonth(next));
    onMonth?.(last < todayKey ? last : todayKey);
  };
  const previousMonth = addMonths(month, -1);
  const latestMonth = month >= startOfMonth(today);
  // A month with nothing logged would be half the card of blank days: it only shows once it has data.
  const previousKey = getLocalDateString(previousMonth).slice(0, 7);
  const showPrevious = !cellText && [...values.keys()].some((date) => date.startsWith(previousKey));
  const months = showPrevious ? [previousMonth, month] : [month];
  // One odd day must not wash out the rest: the scale ends at two and a half times the usual one.
  const logged = [...values.values()].filter((value) => value > 0).sort((a, b) => a - b);
  const usual = logged[Math.floor(logged.length / 2)] ?? 1;
  const maxValue = Math.max(1, Math.min(logged.at(-1) ?? 1, usual * 2.5));

  return (
    <div className="activity-calendar">
      <div className="activity-calendar-navigation">
        <button type="button" aria-label="Mes anterior" onClick={() => turn(-1)}>
          <ChevronLeft size={20} aria-hidden="true" />
        </button>
        <p className="activity-calendar-range" aria-live="polite">
          {showPrevious && (
            <>
              {capitalizeFirst(format(previousMonth, 'MMM yyyy', { locale: es }))}
              <span aria-hidden="true"> – </span>
            </>
          )}
          {capitalizeFirst(format(month, 'MMM yyyy', { locale: es }))}
        </p>
        <button
          type="button"
          aria-label="Mes siguiente"
          disabled={latestMonth}
          onClick={() => turn(1)}
        >
          <ChevronRight size={20} aria-hidden="true" />
        </button>
      </div>
      <div
        className={`activity-calendar-months${onSelect ? ' activity-calendar-months-interactive' : ''}${cellText ? ' has-figures' : ''}`}
        data-single={showPrevious ? undefined : ''}
      >
        {months.map((start) => (
          <div key={getLocalDateString(start)}>
            {showPrevious && (
              <p className="activity-calendar-month">
                {capitalizeFirst(format(start, 'MMMM yyyy', { locale: es }))}
              </p>
            )}
            <div className="activity-calendar-days">
              {['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((day) => (
                <span key={day} className="activity-calendar-weekday" aria-hidden="true">
                  {day}
                </span>
              ))}
              {Array.from({ length: (getDay(start) + 6) % 7 }, (_, index) => (
                <span key={`empty-${index}`} aria-hidden="true" />
              ))}
              {eachDayOfInterval({ start, end: endOfMonth(start) }).map((day) => {
                const date = getLocalDateString(day);
                const value = values.get(date);
                const ratio = Math.min(1, (value ?? 0) / maxValue);
                const intensity = ratio > 0.75 ? 1 : ratio > 0.45 ? 0.82 : ratio > 0.2 ? 0.5 : 0.25;
                const strength = showIntensity ? intensity : 0.2;
                const label = capitalizeFirst(
                  format(day, "EEEE d 'de' MMMM 'de' yyyy", { locale: es }),
                );
                const title = value === undefined ? label : `${label} · ${formatValue(value)}`;
                const className = 'activity-calendar-day';
                const style =
                  value === undefined
                    ? undefined
                    : ({ '--calendar-strength': strength } as CSSProperties);
                const props = {
                  className,
                  style,
                  title,
                  'data-today': date === todayKey,
                  'data-intense': value !== undefined && strength > 0.5,
                };

                return onSelect ? (
                  <button
                    {...props}
                    key={date}
                    type="button"
                    aria-label={
                      value === undefined && date <= todayKey ? `${label} · Sin registro` : title
                    }
                    aria-current={date === todayKey ? 'date' : undefined}
                    aria-pressed={selectedDate === date}
                    disabled={date > todayKey}
                    onClick={() => onSelect(date)}
                  >
                    {day.getDate()}
                    {cellText && value !== undefined && (
                      <b data-long={cellText(value).length > 4 || undefined}>{cellText(value)}</b>
                    )}
                  </button>
                ) : (
                  <span {...props} key={date}>
                    {day.getDate()}
                  </span>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      {!cellText && (
        <div className="activity-calendar-legend">
          <span>{showIntensity ? 'Menos' : 'Sin registro'}</span>
          <div aria-hidden="true">
            <span />
            {(showIntensity ? levels : [0.2]).map((strength) => (
              <span key={strength} style={{ '--calendar-strength': strength } as CSSProperties} />
            ))}
          </div>
          <span>{showIntensity ? 'Más' : 'Con registro'}</span>
        </div>
      )}
    </div>
  );
}
