import { Link } from 'react-router-dom';
import { personName, useCoachClients } from '../../lib/coach/api';
import { clientHref } from '../../lib/coach/workspace';
import { alertHref } from '../../lib/coach/tasks';
import { alertSignals, reasonText, useWeekReview } from '../../lib/coach/weekReview';
import { ClientAvatar } from './ClientAvatar';

const SHOWN = 5;

/**
 * The athletes the week's review marks, one click away from anywhere in the coach's panel. It
 * reads the review the home page counts from, so both always name the same people: red first,
 * then the ones to watch. Only the look with a wide side menu has room for it.
 */
export default function SidebarAttention() {
  const clients = useCoachClients(true);
  const review = useWeekReview(null);
  const byId = new Map((clients.data ?? []).map((link) => [link.linkId, link]));
  const flagged = (Array.isArray(review.data?.rows) ? review.data.rows : [])
    .filter((row) => row.level === 'RED' || row.level === 'AMBER')
    .flatMap((row) => {
      const link = byId.get(row.linkId);
      const why = alertSignals(row)[0];
      return link
        ? [
            {
              link,
              level: row.level,
              why: why ? reasonText(why) : '',
              to: why ? alertHref(row.linkId, why, clientHref) : clientHref(row.linkId),
            },
          ]
        : [];
    })
    .sort((a, b) => Number(b.level === 'RED') - Number(a.level === 'RED'));
  if (!flagged.length) return null;
  return (
    <div className="sidebar-attention">
      <p id="sidebar-attention-title" className="sidebar-attention-title">
        Revisión de la semana
      </p>
      <ul aria-labelledby="sidebar-attention-title">
        {flagged.slice(0, SHOWN).map(({ link, level, why, to }) => (
          <li key={link.linkId}>
            <Link className="nav-item" to={to}>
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
