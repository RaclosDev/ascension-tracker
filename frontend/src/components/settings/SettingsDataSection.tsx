import { SettingsSectionHeader } from './SettingsSectionHeader';
import { Download } from 'lucide-react';
import { DeleteAccountCard } from './DeleteAccountCard';

interface SettingsDataSectionProps {
  isExportingJson: boolean;
  onExportJson: () => void;
  isExportingPhotos: boolean;
  onExportPhotos: () => void;
  onOpenRestoreModal: () => void;
  onExportCsv: () => void;
  onDeleteAccount: () => Promise<void>;
}

export function SettingsDataSection({
  isExportingJson,
  onExportJson,
  isExportingPhotos,
  onExportPhotos,
  onOpenRestoreModal,
  onExportCsv,
  onDeleteAccount,
}: SettingsDataSectionProps) {
  return (
    <>
      {/* Backup & Privacy / Copia de Seguridad */}
      <div className="card mb-4">
        <SettingsSectionHeader title="Tus datos" icon={Download} />
        <div className="settings-card-body">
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
