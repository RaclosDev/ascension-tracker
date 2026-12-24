import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { formatCoachDate } from '@/lib/coach/api';
import {
  useNutritionPlanHistory,
  useNutritionPlanVersion,
  type NutritionPlan,
} from '@/lib/coach/nutritionPlan';
import { NutritionPlanSummary } from './NutritionPlanSummary';
import { formatNumber } from '../../utils/formatNumber';
import { isUnavailable } from '@/lib/workout/api';
import { QueryErrorNotice } from '@/components/QueryErrorNotice';

export function NutritionPlanHistory({
  linkId,
  onUse,
  disabled,
}: {
  linkId: string;
  /** Loads an earlier version in the editor; without it the history is only read. */
  onUse?: (version: NutritionPlan) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const history = useNutritionPlanHistory(linkId, open);
  return (
    <section className="plan-history">
      <button
        type="button"
        className="plan-brief-toggle"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Historial de pautas
        <ChevronDown size={16} aria-hidden />
      </button>
      {open && (
        <div className="mt-3 flex flex-col gap-3">
          <p className="text-sm">
            Últimas 20 versiones de esta relación. Cada una conserva los objetivos y las comidas
            publicados.
          </p>
          {!history.isError && isUnavailable(history) && (
            <QueryErrorNotice retry={() => void history.refetch()} pending />
          )}
          {history.isLoading && (
            <p role="status" className="state-loading">
              Cargando historial…
            </p>
          )}
          {history.isError && (
            <div role="alert">
              No se pudo cargar el historial.{' '}
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void history.refetch()}
              >
                Reintentar historial
              </button>
            </div>
          )}
          {history.data?.length === 0 && <p>No hay pautas publicadas.</p>}
          <ul className="flex flex-col gap-2">
            {history.data?.map((version) => (
              <li key={version.id} className="border rounded-lg p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p>
                      {formatCoachDate(version.createdAt)} ·{' '}
                      {version.status === 'ACTIVE' ? 'Activa' : 'Finalizada'}
                    </p>
                    <p className="text-sm">
                      Entreno {formatNumber(version.training.kcal)} kcal · Descanso{' '}
                      {formatNumber(version.rest.kcal)} kcal
                    </p>
                    {version.endedAt && (
                      <p className="text-xs">Finalizada el {formatCoachDate(version.endedAt)}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    aria-expanded={selected === version.id}
                    onClick={() => setSelected(selected === version.id ? null : version.id)}
                  >
                    {selected === version.id ? 'Cerrar versión' : 'Ver versión'}
                  </button>
                </div>
                {selected === version.id && (
                  <Version
                    key={version.id}
                    linkId={linkId}
                    planId={version.id}
                    onUse={version.status === 'ACTIVE' ? undefined : onUse}
                    disabled={disabled}
                  />
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function Version({
  linkId,
  planId,
  onUse,
  disabled,
}: {
  linkId: string;
  planId: string;
  onUse?: (version: NutritionPlan) => void;
  disabled?: boolean;
}) {
  const version = useNutritionPlanVersion(linkId, planId);
  if (!version.isError && isUnavailable(version))
    return <QueryErrorNotice retry={() => void version.refetch()} pending />;
  if (version.isPending)
    return (
      <p role="status" className="state-loading">
        Cargando versión…
      </p>
    );
  if (version.isError)
    return (
      <div role="alert">
        No se pudo cargar esta versión.{' '}
        <button type="button" className="btn btn-secondary" onClick={() => void version.refetch()}>
          Reintentar versión
        </button>
      </div>
    );
  return (
    <div className="mt-3">
      {onUse && (
        <button
          type="button"
          className="btn btn-secondary mb-3"
          disabled={disabled}
          onClick={() => onUse(version.data)}
        >
          Usar esta versión
        </button>
      )}
      <NutritionPlanSummary plan={version.data} />
    </div>
  );
}
