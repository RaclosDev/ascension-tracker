import { Link } from 'react-router-dom';
import { personName, useCoachClients } from '../../lib/coach/api';
import { signalText, useClientStatus } from '../../lib/coach/clientStatus';
import { clientHref } from '../../lib/coach/workspace';
import { reasonText, useWeekReview } from '../../lib/coach/weekReview';
import { ClientAvatar } from './ClientAvatar';

const SHOWN = 5;

/**
 * The athletes the week's review marks, one click away from anywhere in the coach's panel. It
 * reads the review the home page counts from, so both always name the same people: red first,
 * then the ones to watch. Only the look with a wide side menu has room for it.
 */
export function SidebarAttention() {
  const clients = useCoachClients(true);
  const review = useWeekReview(null);
  const status = useClientStatus(true);
  const today = new Map(
    (Array.isArray(status.data) ? status.data : []).map((item) => [item.linkId, item]),
  );
  const byId = new Map((clients.data ?? []).map((link) => [link.linkId, link]));
  const flagged = (Array.isArray(review.data?.rows) ? review.data.rows : [])
    .filter((row) => row.level === 'RED' || row.level === 'AMBER')
    .flatMap((row) => {
      const link = byId.get(row.linkId);
      const why = row.signals.find((signal) => signal.level === row.level) ?? row.signals[0];
      // Days without logging are counted to today, as the list of athletes counts them.
      const idle = today.get(row.linkId)?.signals.find((signal) => signal.reason === 'INACTIVE');
      const text =
        why?.reason === 'NOT_LOGGING' && idle ? signalText(idle) : why && reasonText(why);
      return link ? [{ link, level: row.level, why: text || '' }] : [];
    })
    .sort((a, b) => Number(b.level === 'RED') - Number(a.level === 'RED'));
  if (!flagged.length) return null;
  return (
    <div className="sidebar-attention">
      <p id="sidebar-attention-title" className="sidebar-attention-title">
        Revisión de la semana <span>{flagged.length}</span>
      </p>
      <ul aria-labelledby="sidebar-attention-title">
        {flagged.slice(0, SHOWN).map(({ link, level, why }) => (
          <li key={link.linkId}>
            <Link className="nav-item" to={clientHref(link.linkId)}>
              <ClientAvatar client={link.client} />
              <span className="nav-label">
                {personName(link.client)}
                {why && <small>{why}</small>}
              </span>
              <span className="sidebar-attention-dot" data-level={level} aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
      {flagged.length > SHOWN && (
        <Link className="sidebar-attention-more" to="/entrenador/atletas?vista=semana">
          Ver los {flagged.length}
        </Link>
      )}
    </div>
  );
}
