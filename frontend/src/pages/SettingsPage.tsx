import { formatNumber } from '../utils/formatNumber';
import { invalidateDiary } from '../lib/nutrition/invalidateDiary';
import { lazy, Suspense, useState, useEffect, useRef, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import api, { exportUserData, exportUserPhotos } from '../api/client';
import { forgetPendingWrites } from '../lib/pendingWrites';
import { forgetWorkoutAccount } from '../lib/workout/storage';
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
import { SettingsAccessCard } from '../components/settings/SettingsAccessCard';
import { PasskeysCard } from '../components/settings/PasskeysCard';
import { apiErrorMessage, myCoachesQuery, useCoachProfile } from '../lib/coach/api';
import { useMyNutritionPlan } from '../lib/coach/nutritionPlan';
import { MAX_WEIGHT_KG, MIN_WEIGHT_KG } from '../utils/weightHelper';
import { macroPercentagesError } from '../utils/macroPercentages';
import { macroErrors, macroGoals } from '../utils/macroGoals';
import { focusInvalid } from '../utils/focusInvalid';
import { SettingsCoachSection } from '../components/settings/SettingsCoachSection';
import { SettingsModulesSection } from '../components/settings/SettingsModulesSection';
import { useLeaveGuard } from '../hooks/use-leave-guard';
import { useKept } from '../hooks/useSessionDraft';
import { useAuth } from '../context/AuthContext';
import { isReauthCancelled } from '../auth/reauthRequest';
import { hasBodyTracking, hasNutrition } from '../lib/appModules';
import { useConsents } from '../lib/consents';
import { isFromLastVisit } from '../lib/lastSeen';
import { settingsQuery, weightDashboardQuery } from '../lib/queries';

/** A coach's plan in force locks the macro editor; if its chunk fails, the editor shows as usual. */
const CoachNutritionGate = lazy(() =>
  import('../components/coach/CoachNutritionGate')
    .then((m) => ({ default: m.CoachNutritionGate }))
    .catch(() => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> })),
);
import { applyThemeColor, readThemeColor } from '../utils/colorHelper';
import { LoadingRegion, Skeleton, SkeletonText } from '../components/ui/skeleton';
import { Scale, Activity, ChevronLeft } from 'lucide-react';
import { keepFocus } from '../utils/keepFocus';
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
  stepGoal?: number | null;
  currentWeight?: number;
  [key: string]: unknown;
}

/** The form as the server has it; the same one tells whether there is something to save. */
function formFrom(saved: Partial<SettingsForm>, healthDenied: boolean): SettingsForm {
  return {
    ...saved,
    // Filler weights of an account without the health permission: the fields start empty.
    ...(healthDenied && !saved.heightCm ? { startWeight: '', goalWeight: '' } : {}),
    startDate: saved.startDate || '',
    macroStrategy: saved.macroStrategy || 'BALANCED',
    customProteinPct: saved.customProteinPct ?? 30,
    customFatPct: saved.customFatPct ?? 35,
    customCarbsPct: saved.customCarbsPct ?? 35,
    customProteinGrams: saved.customProteinGrams ?? 150,
    customFatGrams: saved.customFatGrams ?? 60,
    customCarbsGrams: saved.customCarbsGrams ?? 150,
    kcal: saved.kcal ?? 2000,
    age: saved.age || '',
    heightCm: saved.heightCm || '',
    sex: saved.sex || 'M',
    activityFactor: saved.activityFactor || '1.2',
    stepGoal: saved.stepGoal ?? 0,
  };
}

const PERSONAL_FIELDS = [
  'sex',
  'age',
  'heightCm',
  'activityFactor',
  'startWeight',
  'goalWeight',
  'weeklyGoal',
  'startDate',
] as const;
const MACRO_FIELDS = [
  'macroStrategy',
  'kcal',
  'customProteinGrams',
  'customFatGrams',
  'customCarbsGrams',
  'customProteinPct',
  'customFatPct',
  'customCarbsPct',
  'goalWeight',
  'weeklyGoal',
  'stepGoal',
] as const;

type PersonalField = 'age' | 'heightCm' | 'startWeight' | 'goalWeight' | 'weeklyGoal';
const LIMITS: Record<PersonalField, { min: number; max: number; text: string }> = {
  age: { min: 10, max: 120, text: 'Entre 10 y 120' },
  heightCm: { min: 50, max: 300, text: 'Entre 50 y 300 cm' },
  startWeight: {
    min: MIN_WEIGHT_KG,
    max: MAX_WEIGHT_KG,
    text: `Entre ${MIN_WEIGHT_KG} y ${MAX_WEIGHT_KG} kg`,
  },
  goalWeight: {
    min: MIN_WEIGHT_KG,
    max: MAX_WEIGHT_KG,
    text: `Entre ${MIN_WEIGHT_KG} y ${MAX_WEIGHT_KG} kg`,
  },
  weeklyGoal: { min: -5, max: 5, text: 'Como mucho 5 kg' },
};
/**
 * What is out of its limits, each under its own field. What was already saved so is left alone. An
 * emptied one too: the server keeps the old figure when none comes.
 */
function personalErrors(form: SettingsForm, saved: SettingsForm | null) {
  const wrong: Partial<Record<PersonalField, string>> = {};
  for (const [field, { min, max, text }] of Object.entries(LIMITS) as [
    PersonalField,
    (typeof LIMITS)[PersonalField],
  ][]) {
    const value = String(form[field] ?? '');
    if (value === String(saved?.[field] ?? '')) continue;
    if (value === '') {
      wrong[field] = 'Falta la cifra';
      continue;
    }
    const n = Number(value.replace(',', '.'));
    if (!(n >= min && n <= max)) wrong[field] = text;
  }
  return wrong;
}

/** What is typed and not saved yet stays over what has just come: the sections share one form. */
function keepTyped(typed: SettingsForm, before: SettingsForm, now: SettingsForm): SettingsForm {
  const next = { ...now };
  for (const field of DRAFT_FIELDS)
    if (String(typed[field] ?? '') !== String(before[field] ?? ''))
      Object.assign(next, { [field]: typed[field] });
  return next;
}

const differing = <F extends string>(a: SettingsForm, b: SettingsForm, fields: readonly F[]) =>
  fields.filter((field) => String(a[field] ?? '') !== String(b[field] ?? ''));
const differs = (a: SettingsForm, b: SettingsForm, fields: readonly string[]) =>
  differing(a, b, fields).length > 0;

const DRAFT_FIELDS: readonly string[] = [...new Set([...PERSONAL_FIELDS, ...MACRO_FIELDS])];
type Typed = Record<string, string | number>;
const isTyped = (value: unknown): value is Typed =>
  !!value &&
  typeof value === 'object' &&
  Object.entries(value).every(
    ([field, typed]) =>
      DRAFT_FIELDS.includes(field) && (typeof typed === 'string' || typeof typed === 'number'),
  );

const WEIGHT_PLAN_FIELDS = ['goalWeight', 'weeklyGoal', 'stepGoal'] as const;
const WHOLE_FIELDS: readonly string[] = ['age', 'heightCm'];
const TEXT_FIELDS: readonly string[] = ['sex', 'startDate'];

/** The fields as the server takes them; an empty one is not sent, and the server keeps its own. */
function toSend(form: SettingsForm, fields: readonly string[]) {
  const sent: Record<string, string | number> = {};
  for (const field of fields) {
    const text = String(form[field] ?? '').trim();
    const figure = parseFloat(text.replace(',', '.'));
    if (TEXT_FIELDS.includes(field)) {
      if (text) sent[field] = text;
    } else if (!Number.isNaN(figure))
      sent[field] = WHOLE_FIELDS.includes(field) ? Math.trunc(figure) : figure;
  }
  return sent;
}

/** The sections share one form: going from one to another loses nothing. */
const inSettings = (to: URL) => to.pathname === window.location.pathname;

export default function SettingsPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  // What is typed is told apart from what the server has: the form does not start from the last visit.
  const cached = queryClient.getQueryState<Partial<SettingsForm> | null>(['settings']);
  const cachedSettings =
    cached && !isFromLastVisit(cached.dataUpdatedAt) ? (cached.data ?? undefined) : undefined;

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
    data: knownSettings,
    dataUpdatedAt,
    isError,
    fetchStatus,
    refetch: refetchSettings,
  } = useQuery({
    ...settingsQuery,
    select: (data) => (data ?? undefined) as Partial<SettingsForm> | undefined,
  });

  const querySettings = isFromLastVisit(dataUpdatedAt) ? undefined : knownSettings;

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
  // Coached by someone else, a coach still decides here what they share and when it ends.
  const theirCoaches = useQuery({ ...myCoachesQuery, enabled: isCoach });
  const coached =
    !!theirCoaches.data?.length || (theirCoaches.isLoading && requestedSection === 'coach');
  const coachSections = coached
    ? (['coach', ...COACH_SETTINGS_SECTIONS] as const)
    : COACH_SETTINGS_SECTIONS;
  const activeSection: SettingsSectionId =
    isCoach && !coachSections.includes(requestedSection)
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
  const { toggleHiddenEquipment, setRestPresetPref } = useWorkoutPreferencesActions();

  const [isHevyModalOpen, setIsHevyModalOpen] = useState(false);
  const [isRestoreModalOpen, setIsRestoreModalOpen] = useState(false);
  const { data: customExercises = [] } = useCustomExercises();
  const { logout, user } = useAuth();
  const healthDenied = useConsents().data?.consents?.HEALTH_DATA?.granted === false;
  const { data: dashboard } = useQuery(weightDashboardQuery);

  const handleExportData = async () => {
    try {
      const weights = await api.get('/weights').then((res) => res.data);
      let csvContent = 'data:text/csv;charset=utf-8,Fecha,Peso\n';
      weights.forEach((row: { date: string; weight: number }) => {
        csvContent += `${row.date},${row.weight}\n`;
      });
      const encodedUri = encodeURI(csvContent);
      const link = document.createElement('a');
      link.setAttribute('href', encodedUri);
      link.setAttribute('download', `ascension-peso-${new Date().toISOString().split('T')[0]}.csv`);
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
  // One save at a time: the state greys the button out, the ref stops a second tap before that.
  const [isSaving, setIsSaving] = useState(false);
  const savingRef = useRef(false);
  const saveOnce = async (save: () => Promise<void>) => {
    if (savingRef.current) return;
    savingRef.current = true;
    setIsSaving(true);
    try {
      await save();
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  const handleExportJson = async () => {
    try {
      setIsExportingJson(true);
      await exportUserData();
      toast.success('Copia de seguridad exportada con éxito');
    } catch (error) {
      if (isReauthCancelled(error)) return;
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
      if (await exportUserPhotos()) toast.success('Fotos descargadas');
      else toast('Todavía no tienes fotos que descargar');
    } catch (error) {
      if (isReauthCancelled(error)) return;
      toast.error(apiErrorMessage(error, 'No se han podido descargar las fotos'));
    } finally {
      setIsExportingPhotos(false);
    }
  };

  // Said once a save has failed on them; from then on, as they are typed.
  const [checking, setChecking] = useState({ personal: false, macros: false });
  const savedForm = effectiveSettings && formFrom(effectiveSettings, healthDenied);
  // The steps tried out in the plan and not applied: they are there on coming back from another section.
  const [planSteps, setPlanSteps] = useState<number | null>(null);
  // While a coach's plan is in force the macros are theirs: there is nowhere to apply calories to.
  const myPlan = useMyNutritionPlan();
  const coachSetsMacros = !!myPlan.data || myPlan.isLoading;
  // «Macros» is read-only then: the own step goal is saved with the personal data.
  const personalFields = coachSetsMacros
    ? ([...PERSONAL_FIELDS, 'stepGoal'] as const)
    : PERSONAL_FIELDS;

  const [customColor, setCustomColor] = useState(readThemeColor());
  const handleColorChange = (color: string) => {
    setCustomColor(color);
    applyThemeColor(color);
  };

  // What is half typed outlives an expired session or a reload, until it is saved or left behind.
  const { read: readTyped, keep: keepTypedDraft } = useKept('settings', isTyped);
  const [typedBefore] = useState(readTyped);
  const keepDraft = useRef(keepTypedDraft);
  const [formReady, setFormReady] = useState(false);
  // What each field had when it was last read or saved: what differs from it is still to be saved.
  const settled = useRef<SettingsForm | null>(null);
  const settle = (fields: readonly string[]) => {
    if (!settled.current) return;
    settled.current = {
      ...settled.current,
      ...Object.fromEntries(fields.map((field) => [field, form[field]])),
    };
  };
  useEffect(() => {
    if (querySettings) {
      const now = formFrom(querySettings, healthDenied);
      const before = settled.current;
      settled.current = now;
      setSettings(querySettings as SettingsForm);
      setForm((typed) => (before ? keepTyped(typed, before, now) : { ...now, ...typedBefore }));
      setFormReady(true);
    }
  }, [querySettings, healthDenied, typedBefore]);

  const unsaved = savedForm ? differing(form, savedForm, DRAFT_FIELDS) : [];
  const draft = unsaved.length
    ? JSON.stringify(Object.fromEntries(unsaved.map((field) => [field, form[field] ?? ''])))
    : null;
  useEffect(() => {
    if (formReady) keepDraft.current(draft === null ? null : (JSON.parse(draft) as Typed));
  }, [draft, formReady]);

  /** After a save: what did not change on the server gives no new answer, and the form would stay as it was. */
  const reread = async () => {
    const before = settled.current;
    const { data } = await refetchSettings();
    if (!data || !before) return;
    const now = formFrom(data, healthDenied);
    settled.current = now;
    setForm((typed) => keepTyped(typed, before, now));
  };

  const handleSavePersonal = async () => {
    const wrong = personalErrors(form, savedForm);
    setChecking((now) => ({ ...now, personal: Object.keys(wrong).length > 0 }));
    if (Object.keys(wrong).length > 0) {
      // The coached weight plan saves these from its own section: the fields are in this one.
      if (activeSection !== 'personal') goToSection('personal');
      focusInvalid('.settings-page');
      return;
    }
    try {
      // Only what has been changed here: the rest may be newer on the server, from another device.
      const changed = savedForm ? differing(form, savedForm, personalFields) : personalFields;
      // Shown chosen although the server has none: saved with the rest, as it is on screen.
      const preset = healthDenied
        ? []
        : (['sex', 'activityFactor'] as const).filter((field) => !effectiveSettings?.[field]);
      await api.put('/settings', toSend(form, [...changed, ...preset]));
      toast.success('Datos personales guardados');
      settle(personalFields);
      await reread();
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void invalidateDiary(queryClient);
    } catch (err: unknown) {
      console.error(
        'Error al guardar datos personales:',
        err instanceof Error ? err.message : String(err),
      );
      toast.error(apiErrorMessage(err, 'No se han podido guardar tus datos. Inténtalo de nuevo.'));
    }
  };

  const handleSaveMacros = async () => {
    const goals = { ...form, macroStrategy: form.macroStrategy || 'CUSTOM_GRAMS' };
    const isWrong = Object.keys(macroErrors(goals)).length > 0;
    setChecking((now) => ({ ...now, macros: isWrong }));
    if (isWrong) {
      focusInvalid('.settings-page');
      return;
    }
    const payload = macroGoals(goals);
    if (payload.customProteinPct !== undefined) {
      const pctError = macroPercentagesError(
        payload.customProteinPct,
        payload.customFatPct,
        payload.customCarbsPct,
      );
      if (pctError) {
        toast.error(pctError);
        return;
      }
    }
    try {
      // The goal, the pace and the steps only go if «Plan de peso» has changed them here.
      const goal = savedForm ? differing(form, savedForm, WEIGHT_PLAN_FIELDS) : [];
      await api.put('/settings', { ...toSend(form, goal), ...payload });
      toast.success('Objetivos de macros guardados');
      settle(MACRO_FIELDS);
      await reread();
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void invalidateDiary(queryClient);
    } catch (err: unknown) {
      console.error('Error al guardar macros:', err instanceof Error ? err.message : String(err));
      toast.error(
        apiErrorMessage(err, 'No se han podido guardar los objetivos. Inténtalo de nuevo.'),
      );
    }
  };

  const savePersonal = () => void saveOnce(handleSavePersonal);
  const personalDirty = !!savedForm && differs(form, savedForm, personalFields);
  const macrosDirty = !!savedForm && differs(form, savedForm, MACRO_FIELDS);

  // What belongs to a module switched off is not listed; «Módulos» brings it back, and a link or
  // something still to be saved there keeps it at hand.
  const appModules = knownSettings?.appModules as string | undefined;
  const ownSections = SETTINGS_SECTIONS.map((s) => s.id).filter((id) => {
    if (hasExplicitSection && id === activeSection) return true;
    if (id === 'macros') return hasNutrition(appModules) || macrosDirty;
    if (id === 'meals') return hasNutrition(appModules);
    return id !== 'plan' || hasNutrition(appModules) || hasBodyTracking(appModules);
  });

  useLeaveGuard(personalDirty || macrosDirty, inSettings, () => keepDraft.current(null));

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

  // The title, the way back and the list of sections need no data: they are the same while it
  // loads, and only the open section waits (on a phone's index, nothing does).
  const shell = (panel: ReactNode, after?: ReactNode) => (
    <div
      className={`settings-page ${hasExplicitSection ? 'has-section' : 'is-index'} max-w-5xl mx-auto`}
      style={{ paddingBottom: 'calc(110px + env(safe-area-inset-bottom, 24px))' }}
    >
      <div className="settings-title-row">
        <h1 className="settings-title">Ajustes</h1>
      </div>
      <Link to={{ search: '' }} className="settings-back">
        <ChevronLeft size={18} aria-hidden="true" /> Ajustes
      </Link>

      <div className="settings-layout">
        <SettingsSectionNav
          active={activeSection}
          only={isCoach ? coachSections : ownSections}
          unsaved={[
            ...(personalDirty ? (['personal'] as const) : []),
            ...(macrosDirty ? (['macros'] as const) : []),
          ]}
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

  if (fetchStatus === 'fetching' && !effectiveSettings) {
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
          wrong={checking.personal ? personalErrors(form, savedForm) : undefined}
          form={form}
          setForm={setForm}
          onSave={savePersonal}
          isSaving={isSaving}
          isDirty={personalDirty}
        />
      )}

      {activeSection === 'modules' && <SettingsModulesSection />}

      {activeSection === 'plan' && (
        <div className="card p-4 sm:p-6">
          <SettingsSectionHeader title="Plan de peso" icon={Activity} />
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
              weeklyGoal={String(form.weeklyGoal ?? '')}
              onGoalChange={(goal) => setForm((current) => ({ ...current, ...goal }))}
              stepGoal={planSteps ?? Number(form.stepGoal ?? 0)}
              onStepsChange={setPlanSteps}
              coachKcal={
                myPlan.data && {
                  training: myPlan.data.training.kcal,
                  rest: myPlan.data.rest.kcal,
                }
              }
              ownSteps={
                savedForm?.stepGoal || form.stepGoal
                  ? {
                      value: Number(form.stepGoal ?? 0),
                      onChange: (stepGoal) => setForm((current) => ({ ...current, stepGoal })),
                    }
                  : undefined
              }
              onSave={
                coachSetsMacros
                  ? personalDirty
                    ? savePersonal
                    : undefined
                  : (kcal, goalWeight, _pace, stepGoal) => {
                      setForm({ ...form, kcal, goalWeight, stepGoal });
                      setPlanSteps(null);
                      goToSection('macros');
                      toast.success(
                        `Calorías aplicadas (${formatNumber(kcal)} kcal). Recuerda pulsar «Guardar macros» para confirmar los cambios.`,
                        { duration: 4500 },
                      );
                    }
              }
              saveButtonText={coachSetsMacros ? 'Guardar cambios' : 'Aplicar calorías a macros'}
            />
          </div>
        </div>
      )}

      {activeSection === 'macros' && (
        <div className="card p-4 sm:p-6">
          <SettingsSectionHeader title="Macros" icon={Scale} />
          <div className="settings-card-body">
            <MacroEditorGate>
              <MacroConfigurator
                form={form}
                setForm={setForm as unknown as React.Dispatch<React.SetStateAction<MacroForm>>}
                initialStartWeight={dashboard?.currentWeight || effectiveSettings?.startWeight}
                wrong={checking.macros ? macroErrors(form) : undefined}
              />
              <button
                className="btn btn-primary settings-save min-h-11"
                style={{ width: '100%', marginTop: '0.5rem' }}
                onMouseDown={keepFocus}
                onClick={() => void saveOnce(handleSaveMacros)}
                disabled={isSaving || !macrosDirty}
              >
                {isSaving ? 'Guardando…' : 'Guardar macros'}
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
          onToggleHiddenEquipment={toggleHiddenEquipment}
        />
      )}

      {activeSection === 'coach' && <SettingsCoachSection />}

      {activeSection === 'data' && <SettingsAccessCard />}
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
          onDeleteAccount={async () => {
            await api.delete('/auth/account');
            toast.success('Cuenta borrada');
            forgetPendingWrites();
            if (user) await forgetWorkoutAccount(user.email);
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
