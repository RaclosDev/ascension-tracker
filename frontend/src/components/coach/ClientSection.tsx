import type { ReactNode } from 'react';
import { esNumber } from '../../utils/formatNumber';
import { isUnavailable } from '@/lib/workout/api';
import { QueryErrorNotice } from '../QueryErrorNotice';

const numFmt = esNumber(1);
export const num = (value: number | null | undefined, unit = '') =>
  value == null || !Number.isFinite(value) ? 'Sin datos' : `${numFmt.format(value)}${unit}`;

export function Section({
  title,
  icon,
  children,
}: {
  title: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="card">
      <h2 className="card-title flex items-center gap-2">
        {icon} {title}
      </h2>
      {children}
    </section>
  );
}

export function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wide" style={{ color: 'var(--text-secondary)' }}>
        {label}
      </div>
      <div className="text-lg font-bold text-foreground">{value}</div>
    </div>
  );
}

interface Asked {
  data: unknown;
  isLoading: boolean;
  isError: boolean;
  fetchStatus: string;
}

export function QueryState({ of, loading = true }: { of: Asked[]; loading?: boolean }) {
  if (loading && of.some((query) => query.isLoading))
    return <p className="state-loading">Cargando…</p>;
  if (of.some((query) => query.isError))
    return <p role="alert">No se pudieron cargar estos datos.</p>;
  // Paused for lack of network they neither load nor fail, and the box was left blank.
  if (of.some(isUnavailable)) return <QueryErrorNotice retry={() => undefined} pending />;
  return null;
}
