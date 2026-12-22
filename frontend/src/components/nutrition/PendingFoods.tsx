import { CloudUpload, X } from 'lucide-react';
import { dropPending, usePendingWrites } from '../../lib/pendingWrites';
import { formatNumber } from '../../utils/formatNumber';

/** The food of this day written down without a network: it is here, not in the day's figures yet. */
export function PendingFoods({ date }: { date: string }) {
  const waiting = usePendingWrites().filter(
    ({ url, body }) => url === '/nutrition/logs' && body.date === date,
  );
  if (waiting.length === 0) return null;
  return (
    <section className="card pending-foods" aria-label="Pendiente de enviar">
      <p>
        <CloudUpload size={18} aria-hidden /> Pendiente de enviar
      </p>
      <ul>
        {waiting.map(({ id, body }) => (
          <li key={id}>
            <span>{String(body.product)}</span>
            <span className="tabular-nums">{formatNumber(Number(body.kcal))} kcal</span>
            <button
              type="button"
              className="icon-btn"
              aria-label={`Quitar ${String(body.product)}`}
              onClick={() => dropPending(id)}
            >
              <X size={18} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
