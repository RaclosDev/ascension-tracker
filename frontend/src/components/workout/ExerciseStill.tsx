import { useState, type ReactNode } from 'react';
import { Dumbbell } from 'lucide-react';
import { exerciseThumb } from '@/lib/workout/exerciseThumb';

/** The still of an exercise; a dumbbell (or `fallback`) when it has none or it does not arrive. */
export function ExerciseStill({
  src,
  size = 18,
  className,
  fallback = <Dumbbell size={size} />,
}: {
  src?: string | false | null;
  size?: number;
  className?: string;
  fallback?: ReactNode;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const url = src ? exerciseThumb(src) : undefined;
  if (!url || url === failed) return fallback;
  return (
    <img
      src={url}
      alt=""
      loading="lazy"
      decoding="async"
      className={className}
      onError={() => setFailed(url)}
    />
  );
}
