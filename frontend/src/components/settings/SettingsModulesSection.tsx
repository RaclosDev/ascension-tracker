import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { LayoutGrid } from 'lucide-react';
import api from '../../api/client';
import { isFromLastVisit } from '../../lib/lastSeen';
import { settingsQuery } from '../../lib/queries';
import { APP_MODULE_OPTIONS, normalizeModules, type AppModules } from '../../lib/appModules';
import { SettingsSectionHeader } from './SettingsSectionHeader';

/** Elige qué partes de la app se muestran: el entreno siempre; nutrición y medidas, opcionales. */
export function SettingsModulesSection() {
  const queryClient = useQueryClient();
  const { data, dataUpdatedAt } = useQuery(settingsQuery);
  // The save sends the whole plan back: never the one from the last visit.
  const settings = isFromLastVisit(dataUpdatedAt) ? undefined : data;
  const [saving, setSaving] = useState<AppModules | null>(null);
  const current = normalizeModules(settings?.appModules);

  const choose = async (value: AppModules) => {
    if (!settings || value === current || saving) return;
    setSaving(value);
    try {
      // El PUT exige los campos básicos del plan: reenviamos los que ya hay.
      await api.put('/settings', {
        startWeight: settings.startWeight,
        goalWeight: settings.goalWeight,
        weeklyGoal: settings.weeklyGoal,
        startDate: settings.startDate,
        kcal: settings.kcal,
        appModules: value,
      });
      await queryClient.invalidateQueries({ queryKey: ['settings'] });
      toast.success('Módulos actualizados');
    } catch {
      toast.error('No se pudieron guardar los módulos');
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="card p-4 sm:p-6">
      <SettingsSectionHeader title="Módulos" icon={LayoutGrid} />
      <fieldset className="settings-choices" disabled={!settings || saving !== null}>
        <legend className="sr-only">Qué quieres llevar en la app</legend>
        {APP_MODULE_OPTIONS.map((o) => (
          <label key={o.value} className="settings-choice">
            <input
              type="radio"
              name="settings-modules"
              value={o.value}
              checked={current === o.value}
              onChange={() => void choose(o.value)}
              className="sr-only"
            />
            <span className="settings-choice-mark" aria-hidden="true" />
            <span>
              <span className="settings-choice-title">
                {o.label}
                {saving === o.value && ' · guardando…'}
              </span>
              <span className="settings-choice-desc">{o.description}</span>
            </span>
          </label>
        ))}
      </fieldset>
    </div>
  );
}
