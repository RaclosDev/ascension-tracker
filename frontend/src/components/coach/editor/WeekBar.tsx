import { useState } from 'react';
import { Copy } from 'lucide-react';
import { inputClass, inputStyle } from './fields';
import { NumberInput } from '@/components/ui/number-input';
import { Select } from '@/components/ui/select';

/** Points a week: more is an extra figure. */
const MOST_STEP = 20;

export function WeekBar({
  weeks,
  current,
  hasPercent,
  onSelect,
  onCopy,
}: {
  weeks: number;
  current: number;
  /** The week at hand has percentages: copied forward, they can go up week by week. */
  hasPercent: boolean;
  onSelect: (week: number) => void;
  onCopy: (to: number | 'all', step: number) => void;
}) {
  const [target, setTarget] = useState('');
  const [step, setStep] = useState<number | null>(null);
  const canRise = hasPercent && (target === 'all' ? current < weeks : Number(target) > current);
  const rise = canRise ? Math.min(MOST_STEP, Math.max(0, step ?? 0)) : 0;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <div role="tablist" aria-label="Semanas" className="flex flex-wrap gap-1">
        {Array.from({ length: weeks }, (_, i) => i + 1).map((w) => (
          <button
            key={w}
            type="button"
            role="tab"
            aria-selected={w === current}
            className={w === current ? 'btn btn-primary' : 'btn btn-secondary'}
            onClick={() => onSelect(w)}
          >
            S{w}
          </button>
        ))}
      </div>
      {weeks > 1 && (
        <div className="flex items-center gap-2 ml-auto">
          <Select
            aria-label={`Copiar la semana ${current} a`}
            className={inputClass}
            style={inputStyle}
            value={target}
            onChange={(e) => setTarget(e.target.value)}
          >
            <option value="">Copiar semana {current} a…</option>
            {weeks > 2 && <option value="all">Todas las demás</option>}
            {Array.from({ length: weeks }, (_, i) => i + 1)
              .filter((w) => w !== current)
              .map((w) => (
                <option key={w} value={w}>
                  Semana {w}
                </option>
              ))}
          </Select>
          {canRise && (
            <label className="flex items-center gap-2 text-sm whitespace-nowrap">
              Subir
              <NumberInput
                className={`${inputClass} w-20`}
                style={inputStyle}
                aria-label="Subir % cada semana"
                min={0}
                max={MOST_STEP}
                step={0.25}
                placeholder="0"
                value={step}
                emptyValue={null}
                onValueChange={setStep}
              />
              % por semana
            </label>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            aria-label={`Copiar semana ${current}`}
            disabled={!target}
            onClick={() => {
              onCopy(target === 'all' ? 'all' : Number(target), rise);
              setTarget('');
              setStep(null);
            }}
          >
            <Copy size={16} aria-hidden /> Copiar
          </button>
        </div>
      )}
    </div>
  );
}
