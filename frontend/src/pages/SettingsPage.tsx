import { formatNumber } from '../utils/formatNumber';
import { invalidateDiary } from '../lib/nutrition/invalidateDiary';
import { lazy, Suspense, useState, useEffect, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import api, { exportUserData, exportUserPhotos } from '../api/client';
import toast from 'react-hot-toast';

import WeightLossPlan from '../components/calculators/WeightLossPlan';
import MacroConfigurator, { MacroForm } from '../components/calculators/MacroConfigurator';
import { SettingsMealsSection } from '../components/settings/SettingsMealsSection';
import { useWorkoutStore } from '../lib/workout/store';
import { useCustomExercises, useWorkoutPreferencesActions } from '../lib/workout/api';
import { HevyImportModal } from '../components/workout/HevyImportModal';
import { RestoreBackupModal } from '../components/settings/RestoreBackupModal';
import { SettingsPersonalSection } from '../components/settings/SettingsPersonalSection';
import { SettingsThemeSection } from '../components/settings/SettingsThemeSection';
import { SettingsWorkoutSection } from '../components/settings/SettingsWorkoutSection';
import { SettingsExercisesSection } from '../components/settings/SettingsExercisesSection';
import { SettingsDataSection } from '../components/settings/SettingsDataSection';
import { SettingsConsentCard } from '../components/settings/SettingsConsentCard';
import { PasskeysCard } from '../components/settings/PasskeysCard';
import { apiErrorMessage, useCoachProfile } from '../lib/coach/api';
import { macroPercentagesError } from '../utils/macroPercentages';
import { SettingsCoachSection } from '../components/settings/SettingsCoachSection';
import { SettingsModulesSection } from '../components/settings/SettingsModulesSection';
import { useAuth } from '../context/AuthContext';
import { useConsents } from '../lib/consents';
import { settingsQuery, weightDashboardQuery } from '../lib/queries';

/** A coach's plan in force locks the macro editor; if its chunk fails, the editor shows as usual. */
const CoachNutritionGate = lazy(() =>
  import('../components/coach/CoachNutritionGate')
    .then((m) => ({ default: m.CoachNutritionGate }))
    .catch(() => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> })),
);
import { applyThemeColor, readThemeColor } from '../utils/colorHelper';
import { LoadingRegion, Skeleton, SkeletonText } from '../components/ui/skeleton';
import { Scale, Activity, ChevronLeft, LogOut } from 'lucide-react';
import { SettingsSectionHeader } from '../components/settings/SettingsSectionHeader';
import {
  SETTINGS_SECTIONS,
  COACH_SETTINGS_SECTIONS,
  SettingsSectionNav,
  isSettingsSection,
  type SettingsSectionId,
} from '../components/settings/SettingsSectionNav';

export interface SettingsForm {
  startDate: string;
  macroStrategy: string;
  customProteinPct: string | number;
  customFatPct: string | number;
  customCarbsPct: string | number;
  customProteinGrams: string | number;
  customFatGrams: string | number;
  customCarbsGrams: string | number;
  kcal: string | number;
  age: string | number;
  heightCm: string | number;
  sex: string;
  activityFactor: string;
  startWeight?: string | number;
  goalWeight?: string | number;
  weeklyGoal?: string | number;
  currentWeight?: number;
  [key: string]: unknown;
}

export default function SettingsPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const cachedSettings = queryClient.getQueryData<Partial<SettingsForm>>(['settings']);

  const [settings, setSettings] = useState<SettingsForm | null>(
    () => (cachedSettings as SettingsForm) || null,
  );
  const [form, setForm] = useState<SettingsForm>(() => ({
    startDate: cachedSettings?.startDate || '',
    macroStrategy: cachedSettings?.macroStrategy || 'BALANCED',
    customProteinPct: cachedSettings?.customProteinPct ?? '',
    customFatPct: cachedSettings?.customFatPct ?? '',
    customCarbsPct: cachedSettings?.customCarbsPct ?? '',
    customProteinGrams: cachedSettings?.customProteinGrams ?? '',
    customFatGrams: cachedSettings?.customFatGrams ?? '',
    customCarbsGrams: cachedSettings?.customCarbsGrams ?? '',
    kcal: cachedSettings?.kcal ?? '',
    age: cachedSettings?.age ?? '',
    heightCm: cachedSettings?.heightCm ?? '',
    sex: cachedSettings?.sex || 'M',
    activityFactor: cachedSettings?.activityFactor ? String(cachedSettings.activityFactor) : '1.2',
  }));

  const {
    data: querySettings,
    isLoading: loading,
    isError,
    fetchStatus,
    refetch: refetchSettings,
  } = useQuery({
    ...settingsQuery,
    select: (data) => (data ?? undefined) as Partial<SettingsForm> | undefined,
  });

  const effectiveSettings =
    settings || (querySettings as SettingsForm) || (cachedSettings as SettingsForm) || null;
  // La sección visible sale de la URL (?section=). El antiguo ancla #meals sigue funcionando.
  const sectionParam = searchParams.get('section');
  const isCoach = useCoachProfile().data?.coach === true;
  const requestedSection: SettingsSectionId = isSettingsSection(sectionParam)
    ? sectionParam
    : location.hash === '#meals'
      ? 'meals'
      : 'personal';
  const activeSection: SettingsSectionId =
    isCoach && !COACH_SETTINGS_SECTIONS.includes(requestedSection)
      ? COACH_SETTINGS_SECTIONS[0]
      : requestedSection;
  // En móvil, /settings sin sección es el índice; con sección, solo esa pantalla.
  const hasExplicitSection = isSettingsSection(sectionParam) || location.hash === '#meals';
  const activeSectionLabel = SETTINGS_SECTIONS.find((s) => s.id === activeSection)?.label;
  const goToSection = (section: SettingsSectionId) => navigate({ search: `?section=${section}` });

  const workoutSettings = useWorkoutStore((s) => s.settings);
  const setWorkoutSettings = useWorkoutStore((s) => s.setSettings);
  const restPreset = useWorkoutStore((s) => s.restPreset);
  const setRestPreset = useWorkoutStore((s) => s.setRestPreset);
  const hiddenEquipments = useWorkoutStore((s) => s.hiddenEquipments) || [];
  const toggleHiddenEquipment = useWorkoutStore((s) => s.toggleHiddenEquipment);
  const setHiddenEquipments = useWorkoutStore((s) => s.setHiddenEquipments);
  const {
    prefs: workoutPrefs,
    toggleHiddenEquipment: togglePrefHiddenEquipment,
    setRestPresetPref,
  } = useWorkoutPreferencesActions();

  useEffect(() => {
    if (workoutPrefs?.hiddenEquipments) {
      setHiddenEquipments(workoutPrefs.hiddenEquipments);
    }
  }, [workoutPrefs?.hiddenEquipments, setHiddenEquipments]);

  const [isHevyModalOpen, setIsHevyModalOpen] = useState(false);
  const [isRestoreModalOpen, setIsRestoreModalOpen] = useState(false);
  const { data: customExercises = [] } = useCustomExercises();
  const { logout } = useAuth();
  const healthDenied = useConsents().data?.consents?.HEALTH_DATA?.granted === false;
  const { data: dashboard } = useQuery(weightDashboardQuery);

  const handleExportData = async () => {
    try {
      const weights = await api.get('/weights').then((res) => res.data);
      let csvContent = 'data:text/csv;charset=utf-8,Date,Weight\n';
      weights.forEach((row: { date: string; weight: number }) => {
        csvContent += `${row.date},${row.weight}\n`;
      });
      const encodedUri = encodeURI(csvContent);
      const link = document.createElement('a');
      link.setAttribute('href', encodedUri);
      link.setAttribute(
        'download',
        `ascension_weights_${new Date().toISOString().split('T')[0]}.csv`,
      );
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      toast.success('Datos exportados con éxito');
    } catch {
      toast.error('Error al exportar datos');
    }
  };

  const [isExportingJson, setIsExportingJson] = useState(false);
  const [isExportingPhotos, setIsExportingPhotos] = useState(false);
  const [isSavingPersonal, setIsSavingPersonal] = useState(false);

  const handleExportJson = async () => {
    try {
      setIsExportingJson(true);
      await exportUserData();
      toast.success('Copia de seguridad exportada con éxito');
    } catch (error) {
      console.error(
        'Error al exportar copia de seguridad:',
        error instanceof Error ? error.message : String(error),
      );
      toast.error(apiErrorMessage(error, 'Error al exportar la copia de seguridad'));
    } finally {
      setIsExportingJson(false);
    }
  };

  const handleExportPhotos = async () => {
    try {
      setIsExportingPhotos(true);
      await exportUserPhotos();
      toast.success('Fotos descargadas');
    } catch (error) {
      toast.error(apiErrorMessage(error, 'No se han podido descargar las fotos'));
    } finally {
      setIsExportingPhotos(false);
    }
  };

  const [customColor, setCustomColor] = useState(readThemeColor());
  const handleColorChange = (color: string) => {
    setCustomColor(color);
    applyThemeColor(color);
  };

  useEffect(() => {
    if (querySettings) {
      setSettings(querySettings as SettingsForm);
      setForm({
        ...querySettings,
        // Filler weights of an account without the health permission: the fields start empty.
        ...(healthDenied && !querySettings.heightCm ? { startWeight: '', goalWeight: '' } : {}),
        startDate: querySettings.startDate || '',
        macroStrategy: querySettings.macroStrategy || 'BALANCED',
        customProteinPct: querySettings.customProteinPct || 30,
        customFatPct: querySettings.customFatPct || 35,
        customCarbsPct: querySettings.customCarbsPct || 35,
        customProteinGrams: querySettings.customProteinGrams || 150,
        customFatGrams: querySettings.customFatGrams || 60,
        customCarbsGrams: querySettings.customCarbsGrams || 150,
        kcal: querySettings.kcal || 2000,
        age: querySettings.age || '',
        heightCm: querySettings.heightCm || '',
        sex: querySettings.sex || 'M',
        activityFactor: querySettings.activityFactor || '1.2',
      });
    }
  }, [querySettings, healthDenied]);

  const parseSafeFloat = (val: string | number | null | undefined, fallback: number = 0) => {
    if (val === null || val === undefined || val === '') return fallback;
    const normalized = String(val).replace(',', '.').trim();
    const parsed = parseFloat(normalized);
    return isNaN(parsed) ? fallback : parsed;
  };

  const handleSavePersonal = async () => {
    try {
      setIsSavingPersonal(true);
      await api.put('/settings', {
        startWeight: parseSafeFloat(form.startWeight, Number(effectiveSettings?.startWeight || 0)),
        goalWeight: parseSafeFloat(form.goalWeight, Number(effectiveSettings?.goalWeight || 0)),
        weeklyGoal: parseSafeFloat(form.weeklyGoal, Number(effectiveSettings?.weeklyGoal || 0)),
        startDate: form.startDate || effectiveSettings?.startDate || '',
        age: form.age ? parseInt(String(form.age), 10) : null,
        heightCm: form.heightCm ? parseInt(String(form.heightCm), 10) : null,
        sex: form.sex,
        activityFactor: form.activityFactor ? parseFloat(String(form.activityFactor)) : null,
        // El servidor exige las calorías en cada guardado: van las que ya había, no las del formulario.
        kcal: Math.round(parseSafeFloat(effectiveSettings?.kcal, 2000)),
      });
      toast.success('Datos personales guardados');
      refetchSettings();
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void invalidateDiary(queryClient);
    } catch (err: unknown) {
      console.error(
        'Error al guardar datos personales:',
        err instanceof Error ? err.message : String(err),
      );
      toast.error(apiErrorMessage(err, 'No se han podido guardar tus datos. Inténtalo de nuevo.'));
    } finally {
      setIsSavingPersonal(false);
    }
  };

  const handleSaveMacros = async () => {
    try {
      const strategy = form.macroStrategy || 'CUSTOM_GRAMS';
      const pG = Math.round(parseSafeFloat(form.customProteinGrams, 160) * 10) / 10;
      const fG = Math.round(parseSafeFloat(form.customFatGrams, 65) * 10) / 10;
      const cG = Math.round(parseSafeFloat(form.customCarbsGrams, 190) * 10) / 10;

      const pP = Math.round(parseSafeFloat(form.customProteinPct, 30) * 10) / 10;
      const fP = Math.round(parseSafeFloat(form.customFatPct, 30) * 10) / 10;
      const cP = Math.round(parseSafeFloat(form.customCarbsPct, 40) * 10) / 10;

      let payloadKcal = Math.round(parseSafeFloat(form.kcal, 2000));

      if (strategy === 'CUSTOM_GRAMS') {
        payloadKcal = Math.round(pG * 4 + fG * 9 + cG * 4);
      } else if (strategy === 'CUSTOM_PCT') {
        const pctError = macroPercentagesError(pP, fP, cP);
        if (pctError) {
          toast.error(pctError);
          return;
        }
      }

      await api.put('/settings', {
        startWeight: parseSafeFloat(form.startWeight, Number(effectiveSettings?.startWeight || 0)),
        goalWeight: parseSafeFloat(form.goalWeight, Number(effectiveSettings?.goalWeight || 0)),
        weeklyGoal: parseSafeFloat(form.weeklyGoal, Number(effectiveSettings?.weeklyGoal || 0)),
        startDate: form.startDate || effectiveSettings?.startDate || '',
        macroStrategy: strategy,
        kcal: payloadKcal,
        customProteinGrams: pG,
        customFatGrams: fG,
        customCarbsGrams: cG,
        customProteinPct: String(pP),
        customFatPct: String(fP),
        customCarbsPct: String(cP),
      });
      toast.success('Objetivos de macros guardados');
      refetchSettings();
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void invalidateDiary(queryClient);
    } catch (err: unknown) {
      console.error('Error al guardar macros:', err instanceof Error ? err.message : String(err));
      toast.error(
        apiErrorMessage(err, 'No se han podido guardar los objetivos. Inténtalo de nuevo.'),
      );
    }
  };

  // Nothing on the device and nothing on its way: without a network it stayed blank.
  if ((isError || fetchStatus === 'paused') && !effectiveSettings) {
    return (
      <div className="p-4 text-center">
        <h1 className="settings-title">Ajustes</h1>
        <p className="text-red-500 mb-4">
          No se han podido cargar tus ajustes. Comprueba tu conexión.
        </p>
        <button className="btn btn-primary" onClick={() => refetchSettings()}>
          Reintentar
        </button>
      </div>
    );
  }

  const signOut = () => {
    logout();
    toast.success('Sesión cerrada');
  };
  // The title, the way back and the list of sections need no data: they are the same while it
  // loads, and only the open section waits (on a phone's index, nothing does).
  const shell = (panel: ReactNode, after?: ReactNode) => (
    <div
      className={`settings-page ${hasExplicitSection ? 'has-section' : 'is-index'} max-w-5xl mx-auto`}
      style={{ paddingBottom: 'calc(110px + env(safe-area-inset-bottom, 24px))' }}
    >
      {/* Signing out sits where the eye starts, not at the foot of the list. */}
      <div className="settings-title-row">
        <h1 className="settings-title">Ajustes</h1>
        <button type="button" className="btn btn-secondary settings-logout" onClick={signOut}>
          <LogOut size={16} aria-hidden="true" />
          Cerrar sesión
        </button>
      </div>
      <Link to={{ search: '' }} className="settings-back">
        <ChevronLeft size={18} aria-hidden="true" /> Ajustes
      </Link>

      <div className="settings-layout">
        <SettingsSectionNav
          active={activeSection}
          only={isCoach ? COACH_SETTINGS_SECTIONS : undefined}
          onLogout={signOut}
        />

        <section
          key={activeSection}
          className="settings-section-panel"
          aria-label={activeSectionLabel}
        >
          {panel}
        </section>
      </div>
      {after}
    </div>
  );

  if (loading && !effectiveSettings) {
    return shell(
      <LoadingRegion label="Cargando tus ajustes" className="card p-4 sm:p-6">
        <div className="flex items-center gap-2">
          <Skeleton className="h-5 w-5 rounded-full" />
          <SkeletonText className="text-lg font-semibold">
            {activeSectionLabel ?? 'Ajustes'}
          </SkeletonText>
        </div>
        <SkeletonText as="p" className="mt-2 text-sm">
          Una frase que explica para qué sirve esta sección de los ajustes.
        </SkeletonText>
        <div className="mt-5 grid gap-4">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-11 w-full" />
          ))}
        </div>
      </LoadingRegion>,
    );
  }
  if (!effectiveSettings) return null;

  return shell(
    <>
      {activeSection === 'personal' && (
        <SettingsPersonalSection
          form={form}
          setForm={setForm}
          onSave={handleSavePersonal}
          isSaving={isSavingPersonal}
        />
      )}

      {activeSection === 'modules' && <SettingsModulesSection />}

      {activeSection === 'plan' && (
        <div className="card p-4 sm:p-6">
          <SettingsSectionHeader
            title="Plan de peso"
            icon={Activity}
            description="Calcula las calorías diarias que necesitas para llegar a tu peso objetivo en el plazo que elijas."
          />
          <div className="settings-card-body">
            <WeightLossPlan
              initialWeightKg={String(
                dashboard?.currentWeight ||
                  effectiveSettings?.currentWeight ||
                  effectiveSettings?.startWeight ||
                  '',
              )}
              initialGoalWeight={String(form.goalWeight || '')}
              age={String(form.age)}
              heightCm={String(form.heightCm)}
              sex={form.sex as 'M' | 'F'}
              activityFactor={form.activityFactor}
              onSave={(kcal, goalWeight) => {
                setForm({ ...form, kcal, goalWeight });
                goToSection('macros');
                toast.success(
                  `Calorías aplicadas (${formatNumber(kcal)} kcal). Recuerda pulsar «Guardar macros» para confirmar los cambios.`,
                  { duration: 4500 },
                );
              }}
              saveButtonText="Aplicar calorías a macros"
            />
          </div>
        </div>
      )}

      {activeSection === 'macros' && (
        <div className="card p-4 sm:p-6">
          <SettingsSectionHeader
            title="Estrategia de macros"
            icon={Scale}
            description="Tus calorías diarias y cómo se reparten entre proteína, grasa e hidratos."
          />
          <div className="settings-card-body">
            <MacroEditorGate>
              <MacroConfigurator
                form={form}
                setForm={setForm as unknown as React.Dispatch<React.SetStateAction<MacroForm>>}
                initialStartWeight={dashboard?.currentWeight || effectiveSettings?.startWeight}
              />
              <button
                className="btn btn-primary settings-save min-h-11"
                style={{ width: '100%', marginTop: '0.5rem' }}
                onClick={handleSaveMacros}
              >
                Guardar macros
              </button>
            </MacroEditorGate>
          </div>
        </div>
      )}

      {activeSection === 'meals' && <SettingsMealsSection onSaved={refetchSettings} />}

      {activeSection === 'theme' && (
        <SettingsThemeSection customColor={customColor} onColorChange={handleColorChange} />
      )}

      {activeSection === 'workout' && (
        <SettingsWorkoutSection
          restPreset={restPreset}
          onRestPresetChange={(val) => {
            setRestPreset(val);
            setRestPresetPref(val);
          }}
          workoutSettings={workoutSettings}
          onWorkoutSettingsChange={setWorkoutSettings}
          onOpenHevyModal={() => setIsHevyModalOpen(true)}
        />
      )}

      {activeSection === 'exercises' && (
        <SettingsExercisesSection
          hiddenEquipments={hiddenEquipments}
          onToggleHiddenEquipment={(eq) => {
            toggleHiddenEquipment(eq);
            togglePrefHiddenEquipment(eq);
          }}
        />
      )}

      {activeSection === 'coach' && <SettingsCoachSection />}

      {activeSection === 'data' && <PasskeysCard />}
      {activeSection === 'data' && <SettingsConsentCard />}
      {activeSection === 'data' && (
        <SettingsDataSection
          isExportingJson={isExportingJson}
          onExportJson={handleExportJson}
          isExportingPhotos={isExportingPhotos}
          onExportPhotos={handleExportPhotos}
          onOpenRestoreModal={() => setIsRestoreModalOpen(true)}
          onExportCsv={handleExportData}
          onLogout={signOut}
          onDeleteAccount={async () => {
            await api.delete('/auth/account');
            toast.success('Cuenta borrada');
            // The server already revoked every session; this clears this device and leaves.
            await logout();
          }}
        />
      )}
    </>,
    <>
      <HevyImportModal
        isOpen={isHevyModalOpen}
        onClose={() => setIsHevyModalOpen(false)}
        customExercises={customExercises}
      />
      <RestoreBackupModal
        isOpen={isRestoreModalOpen}
        onClose={() => setIsRestoreModalOpen(false)}
      />
    </>,
  );
}

function MacroEditorGate({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={children}>
      <CoachNutritionGate>{children}</CoachNutritionGate>
    </Suspense>
  );
}
