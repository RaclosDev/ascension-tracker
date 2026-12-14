import { useState, type ReactNode } from 'react';
import { UserPlus } from 'lucide-react';
import { useCoachProfile } from '../../lib/coach/api';
import { useClientTerm } from '../../lib/coach/terms';
import { ActivateCoach } from './ActivateCoach';
import { InviteDialog } from './CoachInvitations';
import { QueryErrorNotice } from '../QueryErrorNotice';
import '../../styles/coach-workspace.css';
import '../../styles/coach-primitives.css';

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
  if (profile.isPending)
    return (
      <p role="status" className="state-loading">
        Cargando tu espacio de entrenador…
      </p>
    );
  if (profile.isError)
    return <QueryErrorNotice retry={() => void profile.refetch()} pending={profile.isFetching} />;
  if (!profile.data?.coach) return <ActivateCoach />;
  return <div className={`fade-in coach-page coach-workspace ${className}`}>{children}</div>;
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
