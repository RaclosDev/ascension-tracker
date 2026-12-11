import { AppWindow } from 'lucide-react';
import { saveSkin, SKIN_LABELS, useSkin } from '../utils/skin';

/** One row of the main menu that swaps the look of the app, while both are being tried out. */
export function SkinToggle({ className = 'nav-item' }: { className?: string }) {
  const skin = useSkin();
  const next = skin === 'mac' ? 'classic' : 'mac';
  const label = `Cambiar a interfaz ${SKIN_LABELS[next].toLowerCase()}`;
  return (
    <button
      type="button"
      className={className}
      data-skin-toggle=""
      title={label}
      style={{ width: '100%', display: 'flex', alignItems: 'center' }}
      onClick={() => saveSkin(next)}
    >
      <span className="nav-icon">
        <AppWindow size={20} aria-hidden />
      </span>
      <span className="nav-label" style={{ flex: 1, textAlign: 'left' }}>
        {label}
      </span>
    </button>
  );
}
