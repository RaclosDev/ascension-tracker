import { useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '../ui/button';
import { androidAppOutdated, openAndroidStoreListing } from '../../lib/android/app';

const DISMISSED_KEY = 'ascension:android-update-dismissed';

/**
 * In the Google Play app, when the installed version is older than the latest one published: a strip
 * with a button to Play. The web updates by itself; only the native part (icon, sign-in, notices)
 * needs a new version. Hidden for the rest of the visit once dismissed.
 */
export function AndroidUpdatePrompt() {
  const [visible, setVisible] = useState(() => {
    try {
      return androidAppOutdated() && sessionStorage.getItem(DISMISSED_KEY) !== '1';
    } catch {
      return androidAppOutdated();
    }
  });
  if (!visible) return null;

  const dismiss = () => {
    try {
      sessionStorage.setItem(DISMISSED_KEY, '1');
    } catch {
      // Se vuelve a mostrar en la próxima carga.
    }
    setVisible(false);
  };

  return (
    <section
      role="status"
      aria-label="Versión nueva de la app"
      className="passkey-strip mb-4 flex flex-wrap items-center gap-x-3 gap-y-2"
    >
      <Download size={20} className="shrink-0" aria-hidden="true" />
      <p className="m-0 min-w-0 flex-1 basis-56 text-sm font-semibold">
        Hay una versión nueva de la app.{' '}
        <span className="font-normal" style={{ color: 'var(--text-secondary)' }}>
          Actualízala en Google Play para tener las últimas mejoras.
        </span>
      </p>
      <Button type="button" size="sm" onClick={openAndroidStoreListing}>
        Actualizar
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={dismiss}>
        Ahora no
      </Button>
    </section>
  );
}
