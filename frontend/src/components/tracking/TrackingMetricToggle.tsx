import { Scale, Footprints, Apple } from 'lucide-react';
import type { TrackingMetric } from './TrackingLadder';

const OPTIONS = [
  { value: 'weight', label: 'Peso', Icon: Scale },
  { value: 'steps', label: 'Pasos', Icon: Footprints },
  { value: 'calories', label: 'Kcal', Icon: Apple },
] as const;

/** Real tabs: the one picked leads the sheet, its figure big and its bars in the ladder. */
export function TrackingMetricToggle({
  value,
  onChange,
}: {
  value: TrackingMetric;
  onChange: (metric: TrackingMetric) => void;
}) {
  return (
    <div
      className="segmented"
      style={{ marginBottom: 'var(--space-xl)', overflowX: 'auto' }}
      role="group"
      aria-label="Métrica principal"
    >
      {OPTIONS.map(({ value: metric, label, Icon }) => (
        <button
          key={metric}
          type="button"
          className="segmented-option"
          aria-pressed={value === metric}
          onClick={() => onChange(metric)}
          style={{
            minWidth: '80px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.35rem',
          }}
        >
          <Icon className="w-4 h-4 inline-block" aria-hidden="true" /> {label}
        </button>
      ))}
    </div>
  );
}
