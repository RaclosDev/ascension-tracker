import type { CSSProperties, Ref } from 'react';
import { Footprints, Scale } from 'lucide-react';
import { formatNumber } from '../../utils/formatNumber';
import { STEPS_DELTAS, WEIGHT_DELTAS } from '../../utils/trackingHelpers';
import '../../styles/tracking-entry.css';

const METRICS = {
  weight: {
    label: 'Peso',
    Icon: Scale,
    unit: 'kg',
    inputMode: 'decimal',
    pattern: '[0-9]*[.,]?[0-9]*',
    placeholder: '00,0',
    deltas: WEIGHT_DELTAS,
    short: (step: number) => formatNumber(Math.abs(step), 2),
    aria: (step: number) =>
      `Ajustar peso en ${step > 0 ? '+' : ''}${step.toFixed(2).replace('.', ',')} kg`,
  },
  steps: {
    label: 'Pasos',
    Icon: Footprints,
    unit: 'pasos',
    inputMode: 'numeric',
    pattern: '[0-9]*',
    placeholder: '0',
    deltas: STEPS_DELTAS,
    short: (step: number) =>
      Math.abs(step) >= 1000 ? `${Math.abs(step) / 1000}k` : String(Math.abs(step)),
    aria: (step: number) => `Ajustar pasos en ${step > 0 ? '+' : ''}${step}`,
  },
} as const;

/** One metric: the figure in the middle, the small steps down on the left and up on the right. */
export function MetricStepper({
  id,
  metric,
  inputRef,
  canStep = true,
  invalid = false,
  value,
  onChange,
  deltas = METRICS[metric].deltas,
  onDelta,
}: {
  id: string;
  metric: keyof typeof METRICS;
  inputRef?: Ref<HTMLInputElement>;
  /** Without a figure to start from there is nothing to add to. */
  canStep?: boolean;
  invalid?: boolean;
  value: string;
  onChange: (value: string) => void;
  deltas?: number[];
  onDelta: (step: number) => void;
}) {
  const { label, Icon, unit, inputMode, pattern, placeholder, short, aria } = METRICS[metric];
  const down = deltas.filter((d) => d < 0).sort((a, b) => a - b);
  const up = deltas.filter((d) => d > 0).sort((a, b) => a - b);
  const chip = (step: number) => (
    <button
      key={step}
      type="button"
      className="te-chip"
      disabled={!canStep}
      onClick={() => onDelta(step)}
      aria-label={aria(step)}
    >
      {step > 0 ? '+' : '−'}
      {short(step)}
    </button>
  );
  return (
    <section className="te-metric">
      <label htmlFor={id} className="te-label">
        <Icon size={16} aria-hidden="true" /> {label}
      </label>
      <div className="te-row">
        <div className="te-chips">{down.map(chip)}</div>
        <div className="te-field">
          <input
            ref={inputRef}
            id={id}
            type="text"
            inputMode={inputMode}
            pattern={pattern}
            autoComplete="off"
            className="te-input"
            style={{ '--chars': Math.max(value.length, placeholder.length) } as CSSProperties}
            placeholder={placeholder}
            value={value}
            aria-invalid={invalid || undefined}
            onChange={(e) => onChange(e.target.value)}
          />
          <span className="te-unit">{unit}</span>
        </div>
        <div className="te-chips">{up.map(chip)}</div>
      </div>
    </section>
  );
}
