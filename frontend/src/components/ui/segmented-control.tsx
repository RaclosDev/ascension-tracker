import { cn } from '../../lib/utils';

export interface SegmentedControlOption {
  label: string;
  value: string;
  /** Why it cannot be chosen yet. */
  blocked?: string;
}

export interface SegmentedControlProps {
  options: SegmentedControlOption[];
  value: string;
  onChange: (value: string) => void;
  className?: string;
}

export function SegmentedControl({ options, value, onChange, className }: SegmentedControlProps) {
  return (
    <div className={cn('segmented', className)}>
      {options.map((option) => {
        const isActive = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            className="segmented-option"
            data-value={option.value}
            aria-pressed={isActive}
            disabled={!!option.blocked}
            title={option.blocked}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
