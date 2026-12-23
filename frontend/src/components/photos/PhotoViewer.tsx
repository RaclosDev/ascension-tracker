import '../../styles/photo-viewer.css';
import { useState } from 'react';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { Columns2 } from 'lucide-react';
import { POSE_LABELS, type ProgressPhoto } from '../../lib/progressPhotos';
import { Dialog, DialogContent, DialogTitle } from '../ui/dialog';
import { Select } from '../ui/select';
import { PhotoImg } from './PhotoImg';

const day = (iso: string) => format(parseISO(iso), 'd MMM yyyy', { locale: es });

/**
 * A progress photo on its own, or beside another of the same pose: the one before on the left. Only
 * photos of the list already on screen, so nothing else is asked for.
 */
export default function PhotoViewer({
  photo,
  photos,
  onClose,
}: {
  photo: ProgressPhoto;
  photos: ProgressPhoto[];
  onClose: () => void;
}) {
  const pose = photos
    .filter((p) => p.pose === photo.pose)
    .sort((a, b) => a.takenOn.localeCompare(b.takenOn) || a.createdAt.localeCompare(b.createdAt));
  const [pair, setPair] = useState<[string, string] | null>(null);
  /** Two of the same day are told apart by their order. */
  const dated = (p: ProgressPhoto) => {
    const same = pose.filter((other) => other.takenOn === p.takenOn);
    return same.length > 1 ? `${day(p.takenOn)} (${same.indexOf(p) + 1})` : day(p.takenOn);
  };
  const find = (id: string) => pose.find((p) => p.id === id) ?? photo;
  const compare = () => {
    const first = pose[0];
    // The first one there is, which shows the most change; seen from the first, the last.
    setPair(first.id === photo.id ? [photo.id, pose.at(-1)!.id] : [first.id, photo.id]);
  };
  const label = (p: ProgressPhoto) => `${POSE_LABELS[p.pose]}, ${day(p.takenOn)}`;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="photo-viewer" data-pair={pair ? '' : undefined}>
        <DialogTitle>{POSE_LABELS[photo.pose]}</DialogTitle>
        {pair ? (
          <div className="photo-pair">
            {pair.map((id, side) => {
              const shown = find(id);
              return (
                <figure key={side}>
                  <PhotoImg photo={shown} alt={label(shown)} className="photo-pair-img" />
                  <Select
                    className="form-input"
                    aria-label={side === 0 ? 'Fecha de la izquierda' : 'Fecha de la derecha'}
                    value={id}
                    onChange={(e) =>
                      setPair(side === 0 ? [e.target.value, pair[1]] : [pair[0], e.target.value])
                    }
                  >
                    {pose.map((p) => (
                      <option key={p.id} value={p.id}>
                        {dated(p)}
                      </option>
                    ))}
                  </Select>
                </figure>
              );
            })}
          </div>
        ) : (
          <>
            <a href={photo.url} target="_blank" rel="noreferrer noopener" title="Abrir en grande">
              <PhotoImg photo={photo} alt={label(photo)} className="photo-single-img" />
            </a>
            <div className="photo-viewer-foot">
              <span>{day(photo.takenOn)}</span>
              {pose.length > 1 && (
                <button type="button" className="btn btn-primary" onClick={compare}>
                  <Columns2 size={18} aria-hidden /> Comparar
                </button>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
