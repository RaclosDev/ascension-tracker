import type React from 'react';
import { Users, Library, Settings, CreditCard, Wrench, Compass } from 'lucide-react';

/** The menu's own outlines for home and follow-ups: plainer than the stock ones at 20 px. */
function NavIcon({ children }: { children: React.ReactNode }) {
  return (
    <svg
      className="lucide w-5 h-5"
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const coachNavItems = [
  {
    path: '/entrenador',
    icon: (
      <NavIcon>
        <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />
      </NavIcon>
    ),
    label: 'Inicio',
    shortLabel: 'Inicio',
  },
  {
    path: '/entrenador/atletas',
    icon: <Users className="w-5 h-5" />,
    label: 'Atletas',
    shortLabel: 'Atletas',
  },
  {
    path: '/entrenador/revisiones',
    icon: (
      <NavIcon>
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        <path d="M8 8h8M8 12h5" />
      </NavIcon>
    ),
    label: 'Seguimientos',
    shortLabel: 'Seguimientos',
  },
  {
    path: '/entrenador/planificacion',
    icon: <Library className="w-5 h-5" />,
    label: 'Biblioteca',
    shortLabel: 'Biblioteca',
  },
  {
    path: '/entrenador/ajustes',
    icon: <Settings className="w-5 h-5" />,
    label: 'Ajustes',
    shortLabel: 'Ajustes',
  },
];

// Lo que no es trabajo diario vive en el menú de la cuenta, al pie del lateral.
export const coachAccountItems = [
  {
    path: '/entrenador/plan',
    icon: <CreditCard className="w-5 h-5" />,
    label: 'Suscripción',
    shortLabel: 'Suscripción',
  },
  {
    path: '/utilities',
    icon: <Wrench className="w-5 h-5" />,
    label: 'Utilidades',
    shortLabel: 'Utilidades',
  },
  {
    path: '/entrenador/guia',
    icon: <Compass className="w-5 h-5" />,
    label: 'Tour',
    shortLabel: 'Tour',
  },
];

export const coachBottomPaths = ['/entrenador', '/entrenador/atletas', '/entrenador/revisiones'];

export function isItemActive(itemPath: string, pathname: string) {
  if (itemPath === '/entrenador') return pathname === '/entrenador';
  if (itemPath === '/entrenador/planificacion')
    return [
      '/entrenador/planificacion',
      '/entrenador/programas',
      '/entrenador/recetas',
      '/entrenador/pautas',
    ].some((path) => pathname === path || pathname.startsWith(`${path}/`));
  if (itemPath === '/entrenador/ajustes' && pathname === '/settings') return true;
  return pathname === itemPath || pathname.startsWith(`${itemPath}/`);
}
