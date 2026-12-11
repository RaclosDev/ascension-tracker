import { Scale, Footprints, Apple } from 'lucide-react';
import type { TrackingMetric } from './TrackingLadder';

const OPTIONS = [
  { value: 'weight', label: 'Peso', Icon: Scale },
  { value: 'steps', label: 'Pasos', Icon: Footprints },
  { value: 'calories', label: 'Kcal', Icon: Apple },
] as const;

/**
 * Switches, not tabs: any mix of weight, steps and kcal can be on at once. The first one on leads
 * (the big figure and the ladder's bars); the last one left stays on, so the sheet is never empty.
 */
export function TrackingMetricToggle({
  value,
  onToggle,
}: {
  value: TrackingMetric[];
  onToggle: (metric: TrackingMetric) => void;
}) {
  return (
    <div
      className="segmented metric-toggle"
      style={{ marginBottom: 'var(--space-xl)', overflowX: 'auto' }}
      role="group"
      aria-label="Métricas mostradas"
    >
      {OPTIONS.map(({ value: metric, label, Icon }) => {
        const on = value.includes(metric);
        return (
          <button
            key={metric}
            type="button"
            className="segmented-option"
            aria-pressed={on}
            data-metric={metric}
            title={on && value.length === 1 ? 'Siempre queda al menos una' : undefined}
            onClick={() => onToggle(metric)}
            style={{
              minWidth: '80px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.35rem',
            }}
          >
            <i className="metric-dot" aria-hidden="true" />
            <Icon className="w-4 h-4 inline-block" aria-hidden="true" /> {label}
          </button>
        );
      })}
    </div>
  );
}
