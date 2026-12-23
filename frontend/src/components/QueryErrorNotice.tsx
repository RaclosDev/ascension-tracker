import { useSyncExternalStore } from 'react';

const watchNetwork = (tell: () => void) => {
  window.addEventListener('online', tell);
  window.addEventListener('offline', tell);
  return () => {
    window.removeEventListener('online', tell);
    window.removeEventListener('offline', tell);
  };
};

export function QueryErrorNotice({ retry, pending }: { retry: () => void; pending: boolean }) {
  // Back on the network everything is asked for again by itself: there is nothing to press.
  const online = useSyncExternalStore(watchNetwork, () => navigator.onLine);
  if (!online)
    return (
      <p role="status" className="query-error query-offline">
        Sin conexión. Se pondrá al día al volver.
      </p>
    );
  return (
    <div role="alert" className="query-error p-4 mb-4 border rounded-lg">
      <p>No se han podido cargar los datos.</p>
      <button type="button" className="btn btn-secondary mt-2" onClick={retry} disabled={pending}>
        {pending ? 'Reintentando…' : 'Reintentar'}
      </button>
    </div>
  );
}
