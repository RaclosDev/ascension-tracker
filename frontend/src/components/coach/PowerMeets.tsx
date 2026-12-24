import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { PowerProfile } from '../../lib/coach/powerlifting';
import {
  meetTotals,
  newPowerMeet,
  usePowerMeets,
  type PowerMeet,
} from '../../lib/coach/powerMeets';
import { QueryErrorNotice } from '../QueryErrorNotice';
import { PowerMeetForm } from './PowerMeetForm';
import { formatAmount } from '../../utils/formatNumber';
import { categoryLabel } from '@/lib/coach/powerMeets';
import { isUnavailable } from '@/lib/workout/api';

export function PowerMeets({
  linkId,
  profile,
  canEdit,
}: {
  linkId: string;
  profile: PowerProfile;
  canEdit: boolean;
}) {
  const meets = usePowerMeets(linkId);
  const [params, setParams] = useSearchParams();
  const selected = params.get('competicion');
  const [showArchived, setShowArchived] = useState(false);
  const choose = (id: string | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set('competicion', id);
    else next.delete('competicion');
    setParams(next);
  };
  if (!meets.isError && isUnavailable(meets))
    return <QueryErrorNotice retry={() => void meets.refetch()} pending />;
  if (meets.isPending)
    return (
      <p role="status" className="state-loading">
        Cargando competiciones…
      </p>
    );
  if (meets.isError)
    return <QueryErrorNotice pending={meets.isFetching} retry={() => void meets.refetch()} />;
  const saved =
    selected === 'nueva' && canEdit
      ? newPowerMeet(linkId, profile)
      : meets.data.find((m) => m.id === selected);
  const today = new Date().toLocaleDateString('sv-SE');
  // With its nine attempts told, it is over whatever its date.
  const over = ({ content }: PowerMeet) =>
    content.date < today || meetTotals(content.attempts).finished;
  return (
    <div className="flex flex-col gap-5">
      {selected ? (
        <>
          {saved ? (
            <PowerMeetForm
              onBack={() => choose(null)}
              key={`${saved.id}:${canEdit}`}
              saved={saved}
              canEdit={canEdit}
              reload={() => void meets.refetch()}
              onSaved={choose}
              others={meets.data}
            />
          ) : (
            <>
              <button className="btn btn-secondary self-start" onClick={() => choose(null)}>
                Volver a competiciones
              </button>
              <p role="alert">Competición no disponible.</p>
            </>
          )}
        </>
      ) : (
        <>
          <div className="pw-toolbar">
            <div className="pw-toolbar-text">
              <h3>Calendario de competiciones</h3>
            </div>
            <label className="pw-check">
              <input
                type="checkbox"
                className="switch"
                checked={showArchived}
                onChange={(e) => setShowArchived(e.target.checked)}
              />
              Mostrar archivadas
            </label>
            {canEdit && (
              <button className="btn btn-primary" onClick={() => choose('nueva')}>
                Nueva competición
              </button>
            )}
          </div>
          {meets.data.filter((m) => showArchived || !m.content.archived).length === 0 && (
            <p className="pw-empty">Sin competiciones todavía.</p>
          )}
          <ul className="pw-meets">
            {meets.data
              .filter((m) => showArchived || !m.content.archived)
              .map((meet) => {
                const totals = meetTotals(meet.content.attempts);
                return (
                  <li key={meet.id}>
                    <button className="card pw-meet" onClick={() => choose(meet.id)}>
                      <span className="pw-meet-date">
                        {new Date(`${meet.content.date}T12:00:00`).toLocaleDateString('es-ES', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                        <span
                          className="pw-status"
                          data-status={!meet.content.archived && !over(meet) ? 'ACTIVE' : undefined}
                        >
                          {meet.content.archived ? 'Archivada' : over(meet) ? 'Pasada' : 'Próxima'}
                        </span>
                      </span>
                      <strong>{meet.content.name}</strong>
                      <span>
                        {meet.content.blocks.length} bloques ·{' '}
                        {meet.content.category
                          ? categoryLabel(meet.content.category)
                          : 'Categoría sin definir'}
                      </span>
                      <span>
                        {totals.actual !== null
                          ? `${totals.finished ? 'Registrado' : 'Provisional'}: ${formatAmount(totals.actual)} kg`
                          : 'Sin total registrado'}
                        {meet.content.targetTotal
                          ? ` · Objetivo: ${formatAmount(meet.content.targetTotal)} kg`
                          : ''}
                      </span>
                    </button>
                  </li>
                );
              })}
          </ul>
        </>
      )}
    </div>
  );
}
