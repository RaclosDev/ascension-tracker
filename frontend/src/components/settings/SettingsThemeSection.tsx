import { Palette } from 'lucide-react';
import { SettingsSectionHeader } from './SettingsSectionHeader';
import { SegmentedControl } from '../ui/segmented-control';
import { saveColorMode, useColorMode, type ColorMode } from '../../utils/colorMode';
import { saveSkin, SKIN_LABELS, useSkin, type Skin } from '../../utils/skin';

interface SettingsThemeSectionProps {
  customColor: string;
  onColorChange: (color: string) => void;
  presets?: string[];
}

const DEFAULT_PRESETS = ['#0b5f74', '#0085FF', '#E11D48', '#FF5E00', '#8B5CF6'];

const MODE_OPTIONS: { label: string; value: ColorMode }[] = [
  { label: 'Claro', value: 'light' },
  { label: 'Oscuro', value: 'dark' },
  { label: 'Sistema', value: 'system' },
];

const SKIN_OPTIONS = (Object.keys(SKIN_LABELS) as Skin[]).map((value) => ({
  label: SKIN_LABELS[value],
  value,
}));

function isColorMode(value: string): value is ColorMode {
  return MODE_OPTIONS.some((option) => option.value === value);
}

export function SettingsThemeSection({
  customColor,
  onColorChange,
  presets = DEFAULT_PRESETS,
}: SettingsThemeSectionProps) {
  const colorMode = useColorMode();
  const skin = useSkin();

  const handleModeChange = (value: string) => {
    if (!isColorMode(value)) return;
    saveColorMode(value);
  };

  return (
    <div className="card p-4 sm:p-6">
      <SettingsSectionHeader
        title="Tema y Apariencia"
        icon={Palette}
        description="Cómo se ve la app en este dispositivo."
      />
      <div className="settings-card-body">
        <div
          className="form-group settings-group"
          role="group"
          aria-labelledby="settings-color-mode-label"
        >
          <h3
            id="settings-color-mode-label"
            className="settings-group-title"
            style={{ marginBottom: '0.75rem' }}
          >
            Modo
          </h3>
          <SegmentedControl options={MODE_OPTIONS} value={colorMode} onChange={handleModeChange} />
          <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.5rem' }}>
            «Sistema» sigue el modo claro u oscuro de tu dispositivo.
          </p>
        </div>
        <div
          className="form-group settings-group"
          role="group"
          aria-labelledby="settings-skin-label"
        >
          <h3
            id="settings-skin-label"
            className="settings-group-title"
            style={{ marginBottom: '0.75rem' }}
          >
            Interfaz
          </h3>
          <SegmentedControl
            options={SKIN_OPTIONS}
            value={skin}
            onChange={(value) => saveSkin(value === 'classic' ? 'classic' : 'mac')}
          />
          <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.5rem' }}>
            «Nueva» es el aspecto de aplicación de escritorio; «Clásica», el de papel y tinta.
          </p>
        </div>
        <div className="form-group settings-group">
          <h3 className="settings-group-title" style={{ marginBottom: '0.75rem' }}>
            Color Principal
          </h3>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <input
              type="color"
              value={customColor}
              onChange={(e) => onColorChange(e.target.value)}
              aria-label="Selector de color personalizado"
              style={{
                width: '44px',
                height: '44px',
                flexShrink: 0,
                padding: '0',
                border: 'none',
                borderRadius: '8px',
                cursor: 'pointer',
                background: 'none',
              }}
            />
            <div style={{ display: 'flex', gap: '2px', flexWrap: 'wrap', alignItems: 'center' }}>
              {presets.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => onColorChange(color)}
                  className="flex items-center justify-center w-11 h-11 p-0 bg-transparent border-none cursor-pointer"
                  title={color}
                  aria-label={`Color ${color}`}
                  aria-pressed={customColor === color}
                >
                  <span
                    className="block w-7 h-7 rounded-full"
                    style={{
                      background: color,
                      outline:
                        customColor === color
                          ? '2px solid var(--text-primary)'
                          : '2px solid transparent',
                      outlineOffset: '3px',
                    }}
                  />
                </button>
              ))}
            </div>
          </div>
          <p
            style={{
              fontSize: '0.8rem',
              color: 'var(--text-secondary)',
              marginTop: '0.75rem',
            }}
          >
            El color acento que elegiste es el {customColor}. Se aplica al momento en toda la app.
          </p>
        </div>
      </div>
    </div>
  );
}
