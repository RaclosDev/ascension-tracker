import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AUTH_PATHS, useAuthLinkState } from './authOverlay';

type Props = {
  to: string;
  children: ReactNode;
  className?: string;
};

// The landing's call to action: a solid ink block that leads to another page of the site. The
// access opens on top of the landing (see authOverlay.ts).
export default function InkButton({ to, children, className = '' }: Props) {
  const authState = useAuthLinkState();
  return (
    <Link
      to={to}
      state={AUTH_PATHS.has(to) ? authState : undefined}
      className={`fam-btn fam-btn--ink ${className}`}
    >
      {children}
    </Link>
  );
}
