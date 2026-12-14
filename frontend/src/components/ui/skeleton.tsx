import type { ElementType, ReactNode } from 'react';
import { cn } from '@/lib/utils';
import './skeleton.css';

function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('animate-pulse rounded-md bg-muted/60', className)} {...props} />;
}

/**
 * Placeholder text: a sample of what will be there («81,2», «12 oct»), in the same element and
 * font, painted as a bar. It takes exactly the line the real text will take, so the screen does
 * not move when the data arrives. `as` picks the element when the container styles its children.
 */
function SkeletonText({
  children,
  as: Tag = 'i',
  className,
}: {
  children: ReactNode;
  as?: ElementType;
  className?: string;
}) {
  return (
    <Tag aria-hidden="true" className={cn('skeleton-text animate-pulse', className)}>
      {children}
    </Tag>
  );
}

/** Wraps a screen while it loads: one «Cargando…» for screen readers, the bars hidden from them. */
function LoadingRegion({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className} role="status" aria-busy="true" aria-label={label}>
      <span className="sr-only">{label}…</span>
      <div aria-hidden="true" style={{ display: 'contents' }}>
        {children}
      </div>
    </div>
  );
}

export { LoadingRegion, Skeleton, SkeletonText };
