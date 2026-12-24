import { useRef } from 'react';
import { ClientAvatar } from '../components/coach/ClientAvatar';
import { Link } from 'react-router-dom';
import { useCoachFilters } from '../lib/coach/useCoachFilters';
import { ArrowRight, Search } from 'lucide-react';
import { personName } from '../lib/coach/api';
import { signalText, weeksWithoutCheckin } from '../lib/coach/clientStatus';
import { shortDate } from '../lib/coach/home';
import { clientHref, useCoachRoster } from '../lib/coach/workspace';
import { useKeepReviewsWalk } from '../lib/coach/rosterWalk';
import { matchesText } from '../utils/searchHelper';
import {
  CoachPageHeader,
  CoachWorkspace,
  WorklistSkeleton,
} from '../components/coach/CoachWorkspace';
import { SectionSkeleton } from '../components/coach/SectionSkeleton';
import { QueryErrorNotice } from '../components/QueryErrorNotice';
import { CoachReviewAgenda } from '../components/coach/CoachReviewAgenda';
import { who } from '@/lib/coach/who';
import { WriteToClient } from '../components/coach/RosterWeek';
import { usePendingCheckins, type PendingCheckin } from '../lib/coach/checkins';
import { useScrollEdges } from '../hooks/use-scroll-edges';
import { isUnavailable } from '@/lib/workout/api';

export default function CoachReviewsPage() {
  return (
    <CoachWorkspace>
      <Reviews />
    </CoachWorkspace>
  );
}

function Reviews() {
  const tabsRef = useRef<HTMLDivElement>(null);
  useScrollEdges(tabsRef);
  const { clients, status, rows, ready } = useCoachRoster();
  const { params, update } = useCoachFilters();
  const waiting = params.get('vista') === 'esperando';
  const agenda = params.get('vista') === 'agenda';
  const search = params.get('q') ?? '';
  const pending = rows.filter((r) => (r.status?.pendingReplies ?? 0) > 0);
  const missing = rows
    .filter((r) => weeksWithoutCheckin(r.status) > 0)
    .sort((a, b) => weeksWithoutCheckin(b.status) - weeksWithoutCheckin(a.status));
  const visible = (waiting ? missing : pending).filter((r) =>
    matchesText(personName(r.link.client), search),
  );
  useKeepReviewsWalk(params.toString(), agenda ? [] : visible.map((r) => r.link.linkId));
  const count = pending.reduce((n, row) => n + (row.status?.pendingReplies ?? 0), 0);
  // One request for the scores of every row, instead of each client's whole check-in history.
  // Asked for together with the roster and waited for: arriving later they made every row taller.
  const scores = usePendingCheckins(!waiting && !agenda);
  const loadingScores = scores.isLoading && pending.length > 0;
  return (
    <>
      <CoachPageHeader title="Seguimientos">
        <Link className="btn btn-secondary" to="/entrenador/ajustes?apartado=seguimiento">
          Editar las preguntas
        </Link>
      </CoachPageHeader>
      <div className="coach-review-bar">
        <div
          ref={tabsRef}
          className="coach-chips coach-review-tabs"
          role="group"
          aria-label="Filtrar seguimientos"
        >
          <button
            type="button"
            className="coach-chip"
            aria-pressed={!waiting && !agenda}
            onClick={() => update('vista', '')}
          >
            Por responder <span className="coach-chip-count">{ready ? count : '—'}</span>
          </button>
          <button
            type="button"
            className="coach-chip"
            aria-pressed={waiting}
            onClick={() => update('vista', 'esperando')}
          >
            Esperando al {who.one}{' '}
            <span className="coach-chip-count">{ready ? missing.length : '—'}</span>
          </button>
          <button
            type="button"
            className="coach-chip"
            aria-pressed={agenda}
            onClick={() => update('vista', 'agenda')}
          >
            Agenda semanal
          </button>
        </div>
        <label className="coach-search">
          <Search size={18} aria-hidden />
          <span className="sr-only">Buscar seguimiento por {who.one}</span>
          <input
            type="search"
            placeholder={`Buscar ${who.one}`}
            value={search}
            onChange={(e) => update('q', e.target.value)}
          />
        </label>
      </div>
      {clients.isError || isUnavailable(clients) ? (
        <QueryErrorNotice retry={() => void clients.refetch()} pending={clients.isFetching} />
      ) : status.isError || isUnavailable(status) ? (
        <QueryErrorNotice retry={() => void status.refetch()} pending={status.isFetching} />
      ) : loadingScores || (!ready && (clients.isPending || status.isPending)) ? (
        agenda ? (
          <SectionSkeleton label="Cargando seguimientos…" />
        ) : (
          <WorklistSkeleton label="Cargando seguimientos…" />
        )
      ) : !ready ? (
        <p role="status">Falta información de seguimiento. Vuelve a cargar los datos.</p>
      ) : (
        <>
          {agenda ? (
            <CoachReviewAgenda rows={rows} search={search} />
          ) : (
            <section
              className="card coach-worklist"
              aria-label={waiting ? `Esperando al ${who.one}` : 'Seguimientos por responder'}
            >
              {visible.length === 0 ? (
                <div className="coach-empty-inline">
                  <h2>
                    {search
                      ? 'No hay coincidencias'
                      : waiting
                        ? 'Nadie se ha retrasado'
                        : 'Todo respondido'}
                  </h2>
                  {!search && !waiting && missing.length > 0 ? (
                    <Link to="?vista=esperando">
                      {missing.length === 1
                        ? 'Falta 1 por enviar'
                        : `Faltan ${missing.length} por enviar`}
                    </Link>
                  ) : (
                    <Link to="/entrenador/atletas">Ver {who.many}</Link>
                  )}
                </div>
              ) : (
                <ul className="coach-action-list">
                  {visible.map(({ link, status: state }) => {
                    const missingSignal = state?.signals.find(
                      (s) => s.reason === 'CHECKIN_MISSING',
                    );
                    return (
                      <li key={link.linkId}>
                        <Link
                          to={`${clientHref(link.linkId, 'revisiones')}&origen=revisiones&lista=${encodeURIComponent(params.toString())}`}
                        >
                          <ClientAvatar client={link.client} />
                          <span>
                            <strong>{personName(link.client)}</strong>
                            <small>
                              {waiting && missingSignal
                                ? signalText(missingSignal)
                                : (state?.pendingReplies ?? 0) > 1
                                  ? `${state?.pendingReplies} por responder`
                                  : state?.lastCheckin
                                    ? `Enviado el ${shortDate(state.lastCheckin)}`
                                    : '1 por responder'}
                            </small>
                          </span>
                          {/* Energy, sleep and pain in the middle of the row, between who and «Revisar». */}
                          {!waiting && (
                            <span className="coach-row-scores">
                              <PendingScores pending={scores.data?.get(link.linkId)} />
                            </span>
                          )}
                          <span className="coach-row-action">
                            {waiting ? 'Ver historial' : 'Revisar'}{' '}
                            <ArrowRight size={16} aria-hidden />
                          </span>
                        </Link>
                        {/* Late with the check-in: a message is usually the next step, right here. */}
                        {waiting && <WriteToClient client={link} />}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}
        </>
      )}
    </>
  );
}

/**
 * How the unanswered check-in went, before opening it: energy and sleep, the low ones marked, and
 * whether something hurts.
 */
function PendingScores({ pending }: { pending: PendingCheckin | undefined }) {
  if (!pending) return null;
  const pain = pending.answers.find(
    (answer) =>
      /molesti|lesi|dolor/i.test(answer.question) &&
      answer.answer.trim() !== '' &&
      !/^(no|nada|ninguna?)\b/i.test(answer.answer.trim()),
  );
  const score = (label: string, value: number) => (
    <span data-low={value <= 2 || undefined}>
      {label} {value}/5
    </span>
  );
  return (
    <small className="coach-review-scores">
      {score('Energía', pending.energy)}
      {score('Sueño', pending.sleep)}
      {pain && <span data-low>Molestia: {pain.answer}</span>}
    </small>
  );
}
