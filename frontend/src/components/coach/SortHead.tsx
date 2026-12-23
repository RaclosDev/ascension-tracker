import { ArrowDown, ArrowUp } from 'lucide-react';

/** A column head that orders its table; pressed again, it turns the order round. */
export function SortHead({
  label,
  active,
  reversed,
  className,
  onSort,
}: {
  label: string;
  active: boolean;
  reversed: boolean;
  className?: string;
  onSort: () => void;
}) {
  const Arrow = active && reversed ? ArrowDown : ArrowUp;
  return (
    <th
      scope="col"
      className={className}
      aria-sort={active ? (reversed ? 'descending' : 'ascending') : undefined}
    >
      <button
        type="button"
        className="roster-sort"
        data-active={active || undefined}
        title={active ? 'Invertir el orden' : `Ordenar por ${label.toLowerCase()}`}
        onClick={onSort}
      >
        <span>{label}</span>
        <Arrow size={12} aria-hidden />
      </button>
    </th>
  );
}
