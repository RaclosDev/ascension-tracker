import { addDays, format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { DatePicker } from '@/components/ui/date-picker';
import { shiftWeek, weekDate } from '@/lib/coach/weeks';
import '../../styles/week-nav.css';

/** «21–27 dic», or «28 dic – 3 ene» when the week changes month. */
export function weekRange(week: string) {
  const monday = parseISO(week);
  const sunday = addDays(monday, 6);
  return monday.getMonth() === sunday.getMonth()
    ? `${format(monday, 'd')}–${format(sunday, 'd MMM', { locale: es })}`
    : `${format(monday, 'd MMM', { locale: es })} – ${format(sunday, 'd MMM', { locale: es })}`;
}

/** The one way to change week across the coach's screens: a step back, the week itself, a step on. */
export function WeekNav({
  week,
  onChange,
  min,
  max,
  label = 'Semana',
}: {
  week: string;
  onChange: (week: string) => void;
  min?: string;
  max?: string;
  label?: string;
}) {
  const current = weekDate();
  return (
    <nav className="week-nav" aria-label={label}>
      <button
        type="button"
        aria-label="Semana anterior"
        disabled={!!min && week <= min}
        onClick={() => onChange(shiftWeek(week, -1))}
      >
        <ChevronLeft size={16} aria-hidden />
      </button>
      <DatePicker
        aria-label="Elegir semana"
        value={week}
        min={min}
        max={max && format(addDays(parseISO(max), 6), 'yyyy-MM-dd')}
        required
        display={(day) => weekRange(weekDate(parseISO(day)))}
        onChange={(day) => day && onChange(weekDate(parseISO(day)))}
      />
      <button
        type="button"
        aria-label="Semana siguiente"
        disabled={!!max && week >= max}
        onClick={() => onChange(shiftWeek(week, 1))}
      >
        <ChevronRight size={16} aria-hidden />
      </button>
      {week !== current && (
        <button type="button" onClick={() => onChange(current)}>
          Hoy
        </button>
      )}
    </nav>
  );
}
