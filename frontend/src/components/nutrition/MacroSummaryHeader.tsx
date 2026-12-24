import { formatNumber } from '@/utils/formatNumber';
import { useRef } from 'react';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { InfoTip } from '@/components/ui/InfoTip';
import { DatePicker } from '@/components/ui/date-picker';
import { isOverTarget, wholeShares } from '../../utils/nutritionHelpers';
import { addDaysToDateString, isTodayLocal } from '../../utils/dateHelper';

interface MacroSummaryHeaderProps {
  date: string;
  onDateChange: (date: string) => void;
  /** Mientras llega el día elegido: las cifras se atenúan; la fecha sigue a mano. */
  loadingDay?: boolean;
  /** What the day already had is not known: only what was written down since, without a network. */
  unread?: boolean;
  consumed: {
    kcal: number;
    protein: number;
    carbs: number;
    fat: number;
  };
  macros: {
    kcal: number;
    protein: number;
    carbs: number;
    fat: number;
    coachName?: string | null;
    dayType?: 'TRAINING' | 'REST' | null;
  };
  /** What the coach wrote for the whole plan. */
  coachNotes?: string | null;
}

const num = (v: unknown) => Math.round(Number(v) || 0);
const pct = (done: number, target: number) =>
  target > 0 ? Math.min(100, Math.max(0, (done / target) * 100)) : 0;

const MACROS = [
  { key: 'protein', label: 'Proteínas', kcalPerGram: 4, tone: 'p' },
  { key: 'carbs', label: 'Hidratos', kcalPerGram: 4, tone: 'c' },
  { key: 'fat', label: 'Grasas', kcalPerGram: 9, tone: 'f' },
] as const;

const dayTitle = (iso: string) => {
  if (isTodayLocal(iso)) return 'Hoy';
  const d = parseISO(iso);
  return format(d, d.getFullYear() === new Date().getFullYear() ? "d 'de' MMMM" : 'd MMM yyyy', {
    locale: es,
  });
};

/** Cambiar de día: pulsar la fecha abre el calendario. Está también mientras carga o si falla. */
export function DayNav({
  date,
  onDateChange,
}: {
  date: string;
  onDateChange: (date: string) => void;
}) {
  const step = (days: number) => onDateChange(addDaysToDateString(date, days));
  return (
    <header className="day-nav">
      <button
        type="button"
        className="day-nav-btn"
        onClick={() => step(-1)}
        aria-label="Día anterior"
      >
        <ChevronLeft size={20} aria-hidden />
      </button>
      <DatePicker
        className="day-nav-date"
        value={date}
        onChange={onDateChange}
        aria-label={`${dayTitle(date)}. Seleccionar fecha del diario nutricional`}
        display={dayTitle}
        required
      />
      <button
        type="button"
        className="day-nav-btn"
        onClick={() => step(1)}
        aria-label="Día siguiente"
      >
        <ChevronRight size={20} aria-hidden />
      </button>
    </header>
  );
}

/** The day's totals against the targets: kcal first, the three macros under it, then the kcal split. */
export default function MacroSummaryHeader({
  date,
  onDateChange,
  loadingDay = false,
  unread = false,
  consumed,
  macros,
  coachNotes,
}: MacroSummaryHeaderProps) {
  const touchX = useRef<number | null>(null);
  const step = (days: number) => onDateChange(addDaysToDateString(date, days));
  const kcal = num(consumed?.kcal);
  const kcalTarget = num(macros?.kcal);
  const left = kcalTarget - kcal;
  const over = isOverTarget(kcal, kcalTarget);
  // A zero would be read as a day without food.
  const unknown = loadingDay || (unread && !kcal);

  const fromMacros = MACROS.map((m) => num(consumed?.[m.key]) * m.kcalPerGram);
  const macroKcal = fromMacros.reduce((a, b) => a + b, 0);
  const shares = wholeShares(fromMacros);

  return (
    <section
      className="card day-totals"
      aria-label="Total del día"
      data-coach={macros.coachName ? '' : undefined}
      aria-busy={loadingDay || undefined}
      onTouchStart={(e) => {
        touchX.current = e.targetTouches[0].clientX;
      }}
      onTouchEnd={(e) => {
        if (touchX.current === null) return;
        const dx = e.changedTouches[0].clientX - touchX.current;
        touchX.current = null;
        if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
      }}
    >
      <DayNav date={date} onDateChange={onDateChange} />
      {macros?.coachName && (
        <p className="day-totals-coach">
          Día de {macros.dayType === 'TRAINING' ? 'entreno' : 'descanso'}
          <InfoTip label="Sobre tu pauta" align="start">
            <span>Pautado por {macros.coachName}.</span>
            {coachNotes && <span className="whitespace-pre-line">{coachNotes}</span>}
          </InfoTip>
        </p>
      )}

      <div className="day-totals-row">
        <p className="day-totals-kcal tabular-nums">
          {unknown ? '–' : formatNumber(kcal)}
          <span>{kcalTarget > 0 ? ` / ${formatNumber(kcalTarget)} kcal` : ' kcal'}</span>
        </p>
        {kcalTarget > 0 && !loadingDay && !unread && (
          <span className="day-totals-pct tabular-nums">
            {kcalTarget > 0 ? Math.round((kcal / kcalTarget) * 100) : 0} %
          </span>
        )}
      </div>
      {kcalTarget > 0 && (
        <div className="macro-bar macro-bar-lg" data-over={over || undefined} aria-hidden>
          <span style={{ width: `${pct(kcal, kcalTarget)}%` }} />
        </div>
      )}
      <p className="day-totals-left" data-over={over || undefined}>
        {loadingDay
          ? '\u00a0'
          : unread
            ? 'Sin contar lo ya registrado'
            : kcalTarget > 0
              ? left < 0
                ? `${formatNumber(Math.abs(left))} kcal de más`
                : `Quedan ${formatNumber(left)} kcal`
              : 'Configura tu objetivo en Ajustes'}
      </p>
      <dl className="day-macros">
        {MACROS.map((m) => {
          const done = num(consumed?.[m.key]);
          const target = num(macros?.[m.key]);
          return (
            <div
              key={m.key}
              className="day-macro"
              data-tone={m.tone}
              data-over={(m.key !== 'protein' && isOverTarget(done, target)) || undefined}
            >
              <dt>{m.label}</dt>
              <dd className="tabular-nums">
                {unknown ? '–' : done}
                <span>{target > 0 ? ` / ${target} g` : ' g'}</span>
              </dd>
              <div className="macro-bar" aria-hidden>
                <span style={{ width: `${pct(done, target)}%` }} />
              </div>
            </div>
          );
        })}
      </dl>

      {macroKcal > 0 && !unread && (
        <div className="day-split">
          <p className="panel-note">Reparto de las kcal</p>
          <div className="day-split-bar" aria-hidden>
            {MACROS.map((m, i) => (
              <span key={m.key} data-tone={m.tone} style={{ flexGrow: fromMacros[i] }} />
            ))}
          </div>
          <ul className="day-split-keys">
            {MACROS.map((m, i) => (
              <li key={m.key} data-tone={m.tone}>
                {m.label} <strong className="tabular-nums">{shares[i]} %</strong>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
