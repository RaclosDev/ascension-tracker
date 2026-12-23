import { forgetPhotoUrl, stablePhotoUrl, type ProgressPhoto } from '../../lib/progressPhotos';

/** A progress photo from the address kept for it; expired before it loaded, the list has a fresh one. */
export function PhotoImg({
  photo,
  alt,
  className,
  lazy,
}: {
  photo: ProgressPhoto;
  alt: string;
  className: string;
  lazy?: boolean;
}) {
  return (
    <img
      key={photo.id}
      src={stablePhotoUrl(photo)}
      onError={(e) => {
        if (e.currentTarget.src === photo.url) return;
        forgetPhotoUrl(photo.id);
        e.currentTarget.src = photo.url;
      }}
      alt={alt}
      loading={lazy ? 'lazy' : undefined}
      decoding="async"
      className={className}
    />
  );
}
