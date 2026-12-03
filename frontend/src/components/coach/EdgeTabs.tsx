import { useRef, type ReactNode } from 'react';
import { useScrollEdges } from '../../hooks/use-scroll-edges';

/** A row of tabs that fades at an edge while more of it is hidden there. */
export function EdgeTabs({
  className,
  label,
  children,
}: {
  className: string;
  label: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  useScrollEdges(ref);
  return (
    <nav ref={ref} className={className} aria-label={label}>
      {children}
    </nav>
  );
}
