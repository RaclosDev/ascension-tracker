import type { ReactNode } from 'react';
import { usePageTitle } from '../../hooks/usePageTitle';
import '../../styles/coach-workspace.css';

export function CoachPageHeader({
  title,
  description,
  children,
  level = 1,
}: {
  title: string;
  /** Use 2 when the page already has its own h1, e.g. inside the athlete workspace. */
  level?: 1 | 2;
  description?: string;
  children?: ReactNode;
}) {
  const Heading = level === 1 ? 'h1' : 'h2';
  usePageTitle(level === 1 ? title : null);
  return (
    <header className="coach-page-heading">
      <div>
        <Heading>{title}</Heading>
        {description && <p className="coach-description">{description}</p>}
      </div>
      {children}
    </header>
  );
}
