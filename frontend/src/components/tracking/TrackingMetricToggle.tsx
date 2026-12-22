import type { TrackingMetric } from './TrackingLadder';

const OPTIONS = [
  { value: 'weight', label: 'Peso', unit: 'kg' },
  { value: 'steps', label: 'Pasos', unit: 'pasos' },
  { value: 'calories', label: 'Kcal', unit: 'kcal' },
] as const;

/**
 * The legend of the chart, and its switches: any mix of weight, steps and kcal can be on at once.
 * The first one on leads (the big figure and the ladder's bars), so here it only gives its name;
 * the others carry this week's figure. The last one left stays on, so the sheet is never empty.
 */
export function TrackingMetricToggle({
  value,
  figures,
  onToggle,
}: {
  value: TrackingMetric[];
  /** This week's average of each metric, already written out. */
  figures: Record<TrackingMetric, string>;
  onToggle?: (metric: TrackingMetric) => void;
}) {
  return (
    <div className="tv-legend tabular-nums" role="group" aria-label="Métricas mostradas">
      {OPTIONS.map(({ value: metric, label, unit }) => {
        const on = value.includes(metric);
        return (
          <button
            key={metric}
            type="button"
            className="tv-legend-item"
            aria-pressed={on}
            aria-label={label}
            data-metric={metric}
            disabled={!onToggle}
            title={on && value.length === 1 ? 'Siempre queda al menos una' : undefined}
            onClick={() => onToggle?.(metric)}
          >
            <i className="metric-dot" aria-hidden="true" />
            {metric === value[0] ? (
              label
            ) : (
              <span>
                <b>{figures[metric]}</b> {unit}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
