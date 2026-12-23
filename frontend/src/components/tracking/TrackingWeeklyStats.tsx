import React from 'react';
import { Scale, Footprints, Apple } from 'lucide-react';
import { WeekData } from '../../types/tracking';
import type { WeightGoal } from '../../utils/weightGoal';
import { formatNumber } from '../../utils/formatNumber';
import { formatBodyAverage } from '../../utils/trackingHelpers';
import '../../styles/tracking-ladder.css';

interface TrackingWeeklyStatsProps {
  week: WeekData;
  showWeight: boolean;
  showSteps: boolean;
  showCalories: boolean;
  /** Daily steps the coach asked for, shown beside the week's average. */
  stepGoal?: number | null;
  /** The athlete's weight goal: only a change towards it is highlighted; unknown, none is. */
  weightGoal?: WeightGoal | null;
}

export const TrackingWeeklyStats: React.FC<TrackingWeeklyStatsProps> = ({
  week,
  showWeight,
  showSteps,
  showCalories,
  stepGoal,
  weightGoal,
}) => {
  const towardsGoal =
    week.deltaWeight !== null &&
    (weightGoal === 'gain' ? week.deltaWeight > 0 : weightGoal === 'lose' && week.deltaWeight < 0);
  return (
    <div
      className="calendar-week-stats"
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(2, max-content)',
        gap: '0.5rem',
        justifyContent: 'end',
      }}
    >
      {showWeight && (
        <>
          <div
            style={{
              fontSize: '0.85rem',
              background: 'var(--bg-secondary)',
              padding: '0.3rem 0.5rem',
              borderRadius: '6px',
              display: 'flex',
              alignItems: 'center',
              gap: '0.3rem',
            }}
          >
            <span className="hide-on-mobile" style={{ color: 'var(--text-secondary)' }}>
              Peso:
            </span>
            <span
              className="show-on-mobile"
              style={{ display: 'none', color: 'var(--text-secondary)' }}
            >
              <Scale className="w-4 h-4 inline-block mr-1" aria-hidden="true" />
            </span>
            <strong style={{ color: 'var(--text-primary)' }}>
              {week.averageWeight !== null ? (
                <>
                  {formatBodyAverage(week.averageWeight)}
                  <span className="hide-on-mobile"> kg</span>
                </>
              ) : (
                '—'
              )}
            </strong>
          </div>
          <div
            style={{
              fontSize: '0.85rem',
              background: 'var(--bg-secondary)',
              padding: '0.3rem 0.5rem',
              borderRadius: '6px',
              display: 'flex',
              alignItems: 'center',
              gap: '0.3rem',
            }}
          >
            <span style={{ color: 'var(--text-secondary)' }}>Cambio:</span>
            <strong
              className={
                week.deltaWeight ? (towardsGoal ? 'delta-good' : 'delta-positive') : 'delta-neutral'
              }
            >
              {week.deltaWeight !== null ? (
                <>
                  {week.deltaWeight > 0
                    ? `+${formatBodyAverage(week.deltaWeight)}`
                    : formatBodyAverage(week.deltaWeight).replace('-', '−')}
                  <span className="hide-on-mobile"> kg</span>
                </>
              ) : (
                '—'
              )}
            </strong>
          </div>
        </>
      )}
      {showSteps && (
        <div
          style={{
            fontSize: '0.85rem',
            background: 'var(--bg-secondary)',
            padding: '0.3rem 0.5rem',
            borderRadius: '6px',
            display: 'flex',
            alignItems: 'center',
            gap: '0.3rem',
          }}
        >
          <span className="hide-on-mobile" style={{ color: 'var(--text-secondary)' }}>
            Pasos al día:
          </span>
          <span
            className="show-on-mobile"
            style={{ display: 'none', color: 'var(--text-secondary)' }}
          >
            <Footprints className="w-4 h-4 inline-block mr-1" aria-hidden="true" />
          </span>
          <strong style={{ color: 'var(--text-primary)' }}>
            {week.averageSteps !== null ? (
              <>
                {formatNumber(week.averageSteps)}
                {stepGoal ? (
                  <span
                    title="Objetivo de pasos al día"
                    style={{ color: 'var(--text-secondary)', fontWeight: 400 }}
                  >
                    {' '}
                    / {formatNumber(stepGoal)}
                  </span>
                ) : null}
                {/* With «/ 8.000» the label already says what the figure is. */}
                {!stepGoal && <span className="hide-on-mobile"> pasos</span>}
              </>
            ) : (
              '—'
            )}
          </strong>
        </div>
      )}
      {showCalories && (
        <div
          style={{
            fontSize: '0.85rem',
            background: 'var(--bg-secondary)',
            padding: '0.3rem 0.5rem',
            borderRadius: '6px',
            display: 'flex',
            alignItems: 'center',
            gap: '0.3rem',
          }}
        >
          <span className="hide-on-mobile" style={{ color: 'var(--text-secondary)' }}>
            Kcal al día:
          </span>
          <span
            className="show-on-mobile"
            style={{ display: 'none', color: 'var(--text-secondary)' }}
          >
            <Apple className="w-4 h-4 inline-block mr-1" aria-hidden="true" />
          </span>
          <strong style={{ color: 'var(--text-primary)' }}>
            {week.averageCalories !== null ? (
              <>
                {formatNumber(week.averageCalories)}
                <span className="hide-on-mobile"> kcal</span>
              </>
            ) : (
              '—'
            )}
          </strong>
        </div>
      )}
    </div>
  );
};
