import { useContext } from 'react';
import { TriangleAlert } from 'lucide-react';
import type { ProgramDay } from '@/lib/coach/coachPrograms';
import { avoidedIn } from '@/lib/coach/setup';
import { who } from '@/lib/coach/who';
import { AthleteAvoided } from './prescribing';

/** Before the name of an exercise the coach ruled out for this athlete, where there is no room to say it. */
export function AvoidedMark({ exerciseId }: { exerciseId: string }) {
  if (!useContext(AthleteAvoided).some((item) => item.exerciseId === exerciseId)) return null;
  return <TriangleAlert className="avoided-mark" size={13} role="img" aria-label="Vetado:" />;
}

/** What a whole program brings that this athlete should not do. It warns, it does not stop anything. */
export function AvoidedNotice({ program }: { program: { days: ProgramDay[] } | undefined }) {
  const names = avoidedIn(program, useContext(AthleteAvoided));
  if (!names.length) return null;
  return (
    <p role="status" className="pg-warn">
      <TriangleAlert className="avoided-mark" size={13} aria-hidden />
      Vetado para este {who.one}: {names.join(', ')}
    </p>
  );
}
