import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { usePageTitle } from '../../hooks/usePageTitle';
import '../../styles/coach-workspace.css';

export function CoachPageHeader({
  title,
  description,
  children,
  back,
  level = 1,
}: {
  title: string;
  /** Use 2 when the page already has its own h1, e.g. inside the athlete workspace. */
  level?: 1 | 2;
  description?: string;
  children?: ReactNode;
  /** The way out of an editor, inside its bar instead of floating above it. */
  back?: { to: string; label: string };
}) {
  const Heading = level === 1 ? 'h1' : 'h2';
  usePageTitle(level === 1 ? title : null);
  return (
    <header className="coach-page-heading">
      <div>
        {back && (
          <Link to={back.to} className="coach-back-link" title={back.label}>
            <ArrowLeft size={16} aria-hidden />
            <span>{back.label}</span>
          </Link>
        )}
        <Heading>{title}</Heading>
        {description && <p className="coach-description">{description}</p>}
      </div>
      {children}
    </header>
  );
}
