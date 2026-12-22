import { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import {
  invitationPath,
  invitationTokenFrom,
  peekPendingInvitation,
  rememberPendingInvitation,
} from '../../lib/coach/api';
import { clearSessionExpired, readSessionExpired } from '../../auth/sessionExpired';
import { useAuth } from '../../context/AuthContext';

/** Signed out: keep the invitation for after sign-in and show the landing page. */
export function RememberInvitation() {
  const token = invitationTokenFrom(useLocation());
  useEffect(() => rememberPendingInvitation(token), [token]);
  return <Navigate to="/login" replace />;
}

/** Signed in: open the invitation that was pending before sign-in, otherwise the dashboard. */
export function HomeRedirect() {
  const { user } = useAuth();
  const [target] = useState(() => {
    const pending = peekPendingInvitation();
    if (pending) return invitationPath(pending);
    // Back to where they were when the session ended on its own, if it is the same person.
    const expired = readSessionExpired();
    return expired && expired.email === user?.email ? expired.path : '/dashboard';
  });
  useEffect(clearSessionExpired, []);
  return <Navigate to={target} replace />;
}

/** The coaches' landing is a public page: with a session, what it offers is in the app. */
export const CoachesRedirect = () => <Navigate to="/entrenador" replace />;
