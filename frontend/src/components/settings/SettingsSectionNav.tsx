import { Link } from 'react-router-dom';
import {
  Activity,
  ChevronRight,
  Database,
  Dumbbell,
  GraduationCap,
  LayoutGrid,
  ListFilter,
  LogOut,
  LucideIcon,
  Palette,
  Scale,
  User,
  Utensils,
} from 'lucide-react';

/** Los grupos del índice, en el orden en que se muestran. */
const SETTINGS_GROUPS = ['Perfil', 'Nutrición', 'Entreno', 'Aplicación'] as const;

type SettingsGroup = (typeof SETTINGS_GROUPS)[number];

export const SETTINGS_SECTIONS = [
  {
    id: 'personal',
    group: 'Perfil',
    label: 'Datos personales',
    icon: User,
  },
  {
    id: 'modules',
    group: 'Perfil',
    label: 'Módulos',
    icon: LayoutGrid,
  },
  {
    id: 'plan',
    group: 'Nutrición',
    label: 'Plan de peso',
    icon: Activity,
  },
  {
    id: 'macros',
    group: 'Nutrición',
    label: 'Macros',
    icon: Scale,
  },
  {
    id: 'meals',
    group: 'Nutrición',
    label: 'Comidas',
    icon: Utensils,
  },
  {
    id: 'workout',
    group: 'Entreno',
    label: 'Entrenamiento',
    icon: Dumbbell,
  },
  {
    id: 'exercises',
    group: 'Entreno',
    label: 'Ejercicios',
    icon: ListFilter,
  },
  {
    id: 'coach',
    group: 'Entreno',
    label: 'Entrenador',
    icon: GraduationCap,
  },
  {
    id: 'theme',
    group: 'Aplicación',
    label: 'Apariencia',
    icon: Palette,
  },
  {
    id: 'data',
    group: 'Aplicación',
    label: 'Datos y cuenta',
    icon: Database,
  },
] as const satisfies readonly {
  id: string;
  group: SettingsGroup;
  label: string;
  icon: LucideIcon;
}[];

export type SettingsSectionId = (typeof SETTINGS_SECTIONS)[number]['id'];

/** A coach account only coaches: no personal data, plan, macros, meals or workouts of its own. */
export const COACH_SETTINGS_SECTIONS: readonly SettingsSectionId[] = ['theme', 'data'];

export function isSettingsSection(value: string | null): value is SettingsSectionId {
  return SETTINGS_SECTIONS.some((section) => section.id === value);
}

interface SettingsSectionNavProps {
  active: SettingsSectionId;
  /** Only these sections; all of them when omitted. */
  only?: readonly SettingsSectionId[];
  /** Closing the session from the index itself, without opening «Datos y cuenta». */
  onLogout?: () => void;
}

/**
 * Índice de Ajustes, agrupado. En móvil es la pantalla de entrada; en escritorio, la columna
 * lateral.
 */
export function SettingsSectionNav({ active, only, onLogout }: SettingsSectionNavProps) {
  const groups = SETTINGS_GROUPS.map((title, index) => ({
    title,
    headingId: `settings-nav-group-${index}`,
    sections: SETTINGS_SECTIONS.filter(
      (section) => section.group === title && (!only || only.includes(section.id)),
    ),
  })).filter((group) => group.sections.length > 0);

  return (
    <nav className="settings-nav" aria-label="Secciones de ajustes">
      {groups.map(({ title, headingId, sections }) => (
        <div key={title}>
          <h2 id={headingId} className="settings-nav-heading">
            {title}
          </h2>
          <ul className="settings-nav-list" aria-labelledby={headingId}>
            {sections.map(({ id, label, icon: Icon }) => {
              const isActive = id === active;
              return (
                <li key={id}>
                  <Link
                    to={{ search: `?section=${id}` }}
                    className={`settings-nav-item ${isActive ? 'is-active' : ''}`}
                    aria-current={isActive ? 'page' : undefined}
                  >
                    <Icon size={18} aria-hidden="true" />
                    <span className="settings-nav-text">{label}</span>
                    <ChevronRight size={18} className="settings-nav-chevron" aria-hidden="true" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {onLogout && (
        <ul className="settings-nav-list settings-nav-exit">
          <li>
            <button
              type="button"
              className="settings-nav-item settings-nav-logout"
              onClick={onLogout}
            >
              <LogOut size={18} aria-hidden="true" />
              <span className="settings-nav-text">Cerrar sesión</span>
            </button>
          </li>
        </ul>
      )}
    </nav>
  );
}
