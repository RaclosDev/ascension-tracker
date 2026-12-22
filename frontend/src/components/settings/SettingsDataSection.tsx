import { Download, UploadCloud, LogOut } from 'lucide-react';
import { DeleteAccountCard } from './DeleteAccountCard';

interface SettingsDataSectionProps {
  isExportingJson: boolean;
  onExportJson: () => void;
  isExportingPhotos: boolean;
  onExportPhotos: () => void;
  onOpenRestoreModal: () => void;
  onExportCsv: () => void;
  onLogout: () => void;
  onDeleteAccount: () => Promise<void>;
}

export function SettingsDataSection({
  isExportingJson,
  onExportJson,
  isExportingPhotos,
  onExportPhotos,
  onOpenRestoreModal,
  onExportCsv,
  onLogout,
  onDeleteAccount,
}: SettingsDataSectionProps) {
  return (
    <>
      {/* Backup & Privacy / Copia de Seguridad */}
      <div
        className="card accordion-card mb-4"
        style={{
          padding: 'var(--space-lg)',
          transition: 'all 0.25s ease',
          border: '1px solid var(--border-subtle)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div className="flex items-center gap-2">
            <Download size={20} style={{ color: 'var(--color-primary)' }} />
            <span
              className="card-title"
              style={{
                margin: 0,
                fontSize: '1rem',
                fontWeight: 600,
                color: 'var(--text-primary)',
              }}
            >
              Tus datos
            </span>
          </div>
        </div>
        <div
          style={{
            marginTop: '1.25rem',
            borderTop: '1px solid var(--border-subtle)',
            paddingTop: '1.25rem',
          }}
        >
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
              marginBottom: '0.75rem',
            }}
          >
            <button
              className="btn btn-secondary min-h-11"
              style={{ width: '100%' }}
              onClick={onExportJson}
              disabled={isExportingJson}
              aria-busy={isExportingJson}
              aria-label={
                isExportingJson ? 'Exportando datos en curso' : 'Exportar copia de seguridad (JSON)'
              }
            >
              {isExportingJson ? 'Exportando…' : 'Descargar todo'}
            </button>
            <button
              className="btn btn-secondary min-h-11"
              style={{ width: '100%' }}
              onClick={onExportPhotos}
              disabled={isExportingPhotos}
              aria-busy={isExportingPhotos}
            >
              {isExportingPhotos ? 'Preparando las fotos…' : 'Descargar mis fotos'}
            </button>
            <button
              className="btn btn-secondary"
              style={{
                width: '100%',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem',
                minHeight: '44px',
              }}
              onClick={onOpenRestoreModal}
            >
              <UploadCloud size={18} />
              Restaurar una copia
            </button>
          </div>
          <button
            className="btn btn-secondary min-h-11"
            style={{ width: '100%' }}
            onClick={onExportCsv}
            aria-label="Exportar datos a CSV"
          >
            Exportar el peso a CSV
          </button>
        </div>
      </div>

      {/* Account / Logout */}
      <div
        className="card accordion-card"
        style={{
          padding: 'var(--space-lg)',
          transition: 'all 0.25s ease',
          border: '1px solid var(--border-subtle)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div className="flex items-center gap-2">
            <LogOut size={20} style={{ color: 'var(--color-primary)' }} />
            <span
              className="card-title"
              style={{
                margin: 0,
                fontSize: '1rem',
                fontWeight: 600,
                color: 'var(--text-primary)',
              }}
            >
              Cuenta
            </span>
          </div>
        </div>
        <div
          style={{
            marginTop: '1.25rem',
            borderTop: '1px solid var(--border-subtle)',
            paddingTop: '1.25rem',
          }}
        >
          <button
            className="btn btn-secondary min-h-11"
            style={{
              width: '100%',
            }}
            onClick={onLogout}
            aria-label="Cerrar sesión"
          >
            Cerrar sesión
          </button>
        </div>
      </div>
      <DeleteAccountCard onConfirm={onDeleteAccount} />
      <nav
        aria-label="Textos legales"
        className="flex flex-wrap gap-x-4 gap-y-2 text-sm"
        style={{ color: 'var(--text-secondary)' }}
      >
        <a href="/privacidad" className="flex min-h-11 items-center underline">
          Privacidad
        </a>
        <a href="/terminos" className="flex min-h-11 items-center underline">
          Términos de uso
        </a>
        <a href="/terminos-entrenadores" className="flex min-h-11 items-center underline">
          Condiciones para entrenadores
        </a>
      </nav>
    </>
  );
}
