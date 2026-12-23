import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  GitBranch,
  Library,
  MoreVertical,
  Plus,
  Tag,
  Trash2,
  Undo2,
} from 'lucide-react';
import '../../styles/plan-meal-menu.css';

export interface PlanMealAction {
  label: string;
  /** What a screen reader hears: names the meal, as the visible label does not. */
  aria: string;
  icon: 'add' | 'copy' | 'tag' | 'option' | 'up' | 'down' | 'save' | 'undo' | 'remove';
  disabled?: boolean;
  run: () => void;
}

const ICONS = {
  add: Plus,
  copy: Copy,
  tag: Tag,
  option: GitBranch,
  up: ArrowUp,
  down: ArrowDown,
  save: Library,
  undo: Undo2,
  remove: Trash2,
};

/**
 * One «⋮» per meal (or per entry of the library) instead of a row of links under each: the editor stays a list of meals, and
 * what can be done to one is a click away. Closes on a pick, on Escape and on a click outside.
 */
export function PlanMealMenu({ label, actions }: { label: string; actions: PlanMealAction[] }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    root.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus();
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return (
    <div className="plan-meal-menu" ref={root}>
      <button
        ref={button}
        type="button"
        className="btn btn-secondary"
        aria-label={label}
        title="Más acciones"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((now) => !now)}
      >
        <MoreVertical size={16} aria-hidden />
      </button>
      {open && (
        <div role="menu" aria-label={label}>
          {actions.map((action) => {
            const Icon = ICONS[action.icon];
            return (
              <button
                key={action.aria}
                type="button"
                role="menuitem"
                aria-label={action.aria}
                data-danger={action.icon === 'remove' || undefined}
                disabled={action.disabled}
                onClick={() => {
                  setOpen(false);
                  action.run();
                }}
              >
                <Icon size={15} aria-hidden />
                {action.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
