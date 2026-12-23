import { TrackingNavigation } from '../components/tracking/TrackingNavigation';
import { useRetryingImport } from '../hooks/use-retrying-import';

// Not in the precache: photos only work online.
const loadProgressPhotos = () => import('../components/photos/ProgressPhotosSection');

export default function TrackingPhotosPage() {
  const photos = useRetryingImport(loadProgressPhotos);
  return (
    <div>
      <h1 className="page-title-desktop">Fotos</h1>
      <TrackingNavigation />
      {photos ? (
        <photos.default />
      ) : (
        <p className="state-loading">
          {navigator.onLine ? 'Cargando…' : 'Las fotos necesitan conexión.'}
        </p>
      )}
    </div>
  );
}
