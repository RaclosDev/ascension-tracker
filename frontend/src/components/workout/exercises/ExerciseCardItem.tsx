import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  MoreVertical,
  Pencil,
  Plus,
  Image as ImageIcon,
  Link as LinkIcon,
  Trash2,
} from 'lucide-react';
import { MUSCLE_LABEL, type Exercise } from '@/lib/workout/types';
import { equipmentLabel } from '@/lib/workout/equipmentOptions';
import { menuPlace, type MenuPlace } from '@/lib/menuPlace';
import { ExerciseStill } from '@/components/workout/ExerciseStill';

export interface ExerciseCardItemProps {
  exercise: Exercise;
  alias?: string;
  customGif?: string;
  lastUsedTimestamp?: number;
  usageCount?: number;
  isMenuOpen: boolean;
  /** Opens or closes this row's menu; gets the exercise id so one handler serves every row. */
  onToggleMenu: (id: string) => void;
  onSelect: (exercise: Exercise) => void;
  onEdit: (exercise: Exercise) => void;
  onRename: (exercise: Exercise) => void;
  onAddVariant: (exercise: Exercise) => void;
  onChangeGif: (exercise: Exercise) => void;
  onMerge: (exercise: Exercise) => void;
  onDelete: (exercise: Exercise) => void;
}

/** The bar at the foot of a phone, and the air around it: a menu under it is not seen. */
const NAV_ROOM = 96;

export const ExerciseCardItem = React.memo(function ExerciseCardItem({
  exercise,
  alias,
  customGif,
  lastUsedTimestamp,
  usageCount,
  isMenuOpen,
  onToggleMenu,
  onSelect,
  onEdit,
  onRename,
  onAddVariant,
  onChangeGif,
  onMerge,
  onDelete,
}: ExerciseCardItemProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const toggleMenu = useCallback(() => onToggleMenu(exercise.id), [onToggleMenu, exercise.id]);

  /** The option goes away with the menu: the button is left with the focus, to come back to it. */
  const choose = (action: (exercise: Exercise) => void) => {
    toggleMenu();
    menuRef.current?.querySelector('button')?.focus();
    action(exercise);
  };

  const [place, setPlace] = useState<MenuPlace | null>(null);
  useLayoutEffect(() => {
    const button = menuRef.current?.querySelector('button')?.getBoundingClientRect();
    const menu = menuRef.current?.querySelector('[role="menu"]')?.getBoundingClientRect();
    setPlace(isMenuOpen && button && menu ? menuPlace(button, menu.height, NAV_ROOM) : null);
  }, [isMenuOpen]);

  useEffect(() => {
    if (!isMenuOpen) return;

    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        toggleMenu();
      }
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      toggleMenu();
      menuRef.current?.querySelector('button')?.focus();
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isMenuOpen, toggleMenu]);

  const displayGif = customGif !== 'none' && (customGif || exercise.gifUrl);
  const displayName = alias || exercise.name;
  const muscleText = MUSCLE_LABEL[exercise.muscle as keyof typeof MUSCLE_LABEL] || exercise.muscle;

  const lastUsed =
    lastUsedTimestamp === undefined
      ? null
      : new Date(lastUsedTimestamp).toLocaleDateString('es-ES', {
          day: 'numeric',
          month: 'short',
          ...(new Date(lastUsedTimestamp).getFullYear() === new Date().getFullYear()
            ? {}
            : { year: 'numeric' }),
        });
  const uses = usageCount ?? 0;
  const equipmentText = equipmentLabel(exercise.equipment);

  return (
    <li className="ex-row">
      <button type="button" onClick={() => onSelect(exercise)} className="ex-row-main">
        <span className="ex-thumb" aria-hidden="true">
          <ExerciseStill src={displayGif} />
        </span>
        <span className="ex-text">
          <span className="ex-name">
            {displayName}
            {exercise.custom && <span className="ex-own">Propio</span>}
          </span>
          <span className="ex-meta">
            {/* What it is done with gives way to how often it has been done. */}
            {muscleText}
            {!lastUsed && ` · ${equipmentText}`}
            {lastUsed && (
              <span className="ex-used tabular-nums">
                {' '}
                · {uses} {uses === 1 ? 'vez' : 'veces'} · {lastUsed}
              </span>
            )}
          </span>
        </span>
      </button>

      <div className="ex-menu-wrap" ref={menuRef}>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toggleMenu();
          }}
          className="icon-btn ex-menu-btn"
          aria-label={`Opciones de ${displayName}`}
          aria-haspopup="menu"
          aria-expanded={isMenuOpen}
        >
          <MoreVertical size={18} aria-hidden="true" />
        </button>

        {isMenuOpen && (
          <div
            role="menu"
            className="ex-menu"
            data-up={place?.up || undefined}
            style={place?.maxHeight ? { maxHeight: place.maxHeight, overflowY: 'auto' } : undefined}
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => choose(exercise.custom ? onEdit : onRename)}
              className="ex-menu-item"
            >
              <Pencil size={15} />
              {exercise.custom ? 'Editar' : 'Renombrar'}
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => choose(onAddVariant)}
              className="ex-menu-item"
            >
              <Plus size={16} />
              Añadir variante
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => choose(onChangeGif)}
              className="ex-menu-item"
            >
              <ImageIcon size={16} />
              Cambiar imagen
            </button>

            {exercise.custom && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => choose(onMerge)}
                  className="ex-menu-item"
                >
                  <LinkIcon size={16} />
                  Fusionar
                </button>
                <div className="ex-menu-sep" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => choose(onDelete)}
                  className="ex-menu-item ex-menu-danger"
                >
                  <Trash2 size={16} />
                  Eliminar
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </li>
  );
});
