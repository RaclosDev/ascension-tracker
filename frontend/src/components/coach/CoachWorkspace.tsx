import { useState, type ReactNode } from 'react';
import { UserPlus } from 'lucide-react';
import { useCoachProfile } from '../../lib/coach/api';
import { useClientTerm } from '../../lib/coach/terms';
import { ActivateCoach } from './ActivateCoach';
import { InviteDialog } from './CoachInvitations';
import { QueryErrorNotice } from '../QueryErrorNotice';
import { Skeleton } from '../ui/skeleton';
import '../../styles/coach-workspace.css';
import '../../styles/coach-primitives.css';
import '../../styles/coach-avatar.css';

// Its own module: athlete screens (Utilidades) use the header without loading the workspace.
export { CoachPageHeader } from './CoachPageHeader';

export function CoachWorkspace({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  const profile = useCoachProfile();
  // Fading in only makes sense for a page that paints whole at once, not for one still loading.
  const [ready] = useState(profile.isSuccess);
  if (profile.isError)
    return <QueryErrorNotice retry={() => void profile.refetch()} pending={profile.isFetching} />;
  if (profile.isSuccess && !profile.data?.coach) return <ActivateCoach />;
  // The page mounts while the profile loads: its own placeholders have the final shape and its data is
  // requested at the same time, instead of a generic message first and the page's requests after it.
  return (
    <div
      className={`coach-page coach-workspace ${ready ? 'fade-in' : ''} ${className}`}
      aria-busy={profile.isPending || undefined}
    >
      {children}
    </div>
  );
}

/** A list of people to act on while it loads: the same card and rows, so the real ones land in place. */
export function WorklistSkeleton({ label, rows = 6 }: { label: string; rows?: number }) {
  return (
    <section className="card coach-worklist" role="status" aria-label={label}>
      <ul className="coach-action-list" aria-hidden="true">
        {Array.from({ length: rows }, (_, i) => (
          <li key={i}>
            <div className="coach-row-skeleton">
              <span className="coach-client-avatar animate-pulse" />
              <span className="flex flex-col gap-1.5">
                <Skeleton className="h-4 w-36" />
                <Skeleton className="h-3 w-24" />
              </span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function InviteClientButton() {
  const [open, setOpen] = useState(false);
  const term = useClientTerm();
  return (
    <>
      <button
        data-tour="invite-client"
        className="btn btn-primary"
        type="button"
        onClick={() => setOpen(true)}
      >
        <UserPlus size={16} aria-hidden /> Invitar {term.one}
      </button>
      <InviteDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
