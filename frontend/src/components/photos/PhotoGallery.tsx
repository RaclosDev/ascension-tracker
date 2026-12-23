import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { Suspense, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useWarmCode } from '../../hooks/use-warm-code';
import { groupByDay, POSE_LABELS, type ProgressPhoto } from '../../lib/progressPhotos';
import { lazyWithRetry, remembered } from '../../utils/lazyWithRetry';
import { PhotoImg } from './PhotoImg';

const viewer = remembered(() => import('./PhotoViewer'));
const PhotoViewer = lazyWithRetry(viewer);
const OPENS = [viewer];

const dayLabel = (iso: string) => format(parseISO(iso), "d 'de' MMMM yyyy", { locale: es });

/** Progress photos by day, newest first. Tapping a photo opens it, to see it big or beside another. */
export function PhotoGallery({
  photos,
  onDelete,
  deleting,
}: {
  photos: ProgressPhoto[];
  onDelete?: (photo: ProgressPhoto) => void;
  deleting?: boolean;
}) {
  const [open, setOpen] = useState<string | null>(null);
  // By its id: the list is read again every few minutes with new addresses.
  const shown = photos.find((photo) => photo.id === open);
  useWarmCode(OPENS);
  return (
    <div className="flex flex-col gap-4">
      {groupByDay(photos).map((day) => (
        <section key={day.takenOn} aria-label={dayLabel(day.takenOn)}>
          <h3 className="text-sm font-semibold mb-2" style={{ color: 'var(--text-secondary)' }}>
            {dayLabel(day.takenOn)}
          </h3>
          <ul className="grid grid-cols-3 gap-2">
            {day.photos.map((photo) => {
              const label = `${POSE_LABELS[photo.pose]}, ${dayLabel(photo.takenOn)}`;
              return (
                <li key={photo.id} className="relative min-w-0">
                  <button
                    type="button"
                    className="block w-full"
                    aria-haspopup="dialog"
                    onClick={() => setOpen(photo.id)}
                  >
                    <PhotoImg
                      photo={photo}
                      alt={label}
                      lazy
                      className="w-full aspect-[3/4] object-cover rounded-lg bg-black/20"
                    />
                  </button>
                  <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    {POSE_LABELS[photo.pose]}
                  </span>
                  {onDelete && (
                    <button
                      type="button"
                      className="photo-remove absolute top-1 right-1 rounded-full p-2 bg-black/60 text-[#fff]"
                      aria-label={`Borrar foto: ${label}`}
                      disabled={deleting}
                      onClick={() => onDelete(photo)}
                    >
                      <Trash2 size={16} aria-hidden />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {shown && (
        <Suspense fallback={null}>
          <PhotoViewer photo={shown} photos={photos} onClose={() => setOpen(null)} />
        </Suspense>
      )}
    </div>
  );
}
