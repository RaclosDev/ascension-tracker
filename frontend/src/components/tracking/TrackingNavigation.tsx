import { useQuery } from '@tanstack/react-query';
import { NavLink } from 'react-router-dom';
import { settingsQuery } from '../../lib/queries';

const sections = [
  { path: '/tracking', label: 'Semanal' },
  { path: '/tracking/pasos', label: 'Pasos' },
  { path: '/tracking/peso', label: 'Peso' },
  { path: '/tracking/fotos', label: 'Fotos' },
];

export function TrackingNavigation() {
  // Only when it is known there are none: not while it loads nor if it fails.
  const noPhotos = useQuery(settingsQuery).data?.photosAvailable === false;
  return (
    <nav aria-label="Seguimiento" className="segmented mb-6">
      {sections
        .filter(({ path }) => !noPhotos || path !== '/tracking/fotos')
        .map(({ path, label }) => (
          <NavLink key={path} to={path} end className="segmented-option">
            {label}
          </NavLink>
        ))}
    </nav>
  );
}
