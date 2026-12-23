import { useState, type ReactNode } from 'react';

/** «AG» for «Ana García López». */
export const initialsOf = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => [...part][0])
    .join('')
    .toLocaleUpperCase('es');

/**
 * A profile photo over what stands for it (initials or an icon): that shows from the first paint, the
 * photo takes its place when it arrives, and it stays if the photo fails. Its parent sets size and shape.
 */
export function ProfilePhoto({ src, children }: { src?: string | null; children: ReactNode }) {
  const [failed, setFailed] = useState<string | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  return (
    <>
      {(!src || shown !== src) && children}
      {src && src !== failed && (
        <img
          className="profile-photo"
          src={src}
          alt=""
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => setShown(src)}
          onError={() => setFailed(src)}
        />
      )}
    </>
  );
}
