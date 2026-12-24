import { useEffect, useRef, useState } from 'react';
import { DecimalTextInput } from './ui/decimal-input';
import { useAuth } from '../context/AuthContext';
import api from '../api/client';
import toast from 'react-hot-toast';
import { User, Scale, Activity, Users } from 'lucide-react';
import {
  APP_MODULE_OPTIONS,
  hasNutrition,
  normalizeModules,
  type AppModules,
} from '../lib/appModules';
import {
  apiErrorMessage,
  invitationPath,
  invitationTokenFrom,
  peekPendingInvitation,
  personName,
  useCoachProfile,
  useInvitationPreview,
  type InvitationProfile,
} from '../lib/coach/api';
import { useConsents } from '../lib/consents';
import { useKept } from '../hooks/useSessionDraft';
import { useOnboardingSteps } from '../hooks/use-onboarding-steps';
import { CoachAccessRequest } from './coach/CoachAccessRequest';
import { calcBmr, calcTdee, parseNumber } from '../utils/nutritionCalculators';
import { getLocalDateString } from '../utils/dateHelper';
import WeightLossPlan from './calculators/WeightLossPlan';
import { weightGoal } from '../utils/weightGoal';
import MacroConfigurator from './calculators/MacroConfigurator';
import { macroErrors, macroGoals } from '../utils/macroGoals';
import { macroPercentagesError } from '../utils/macroPercentages';
import { aboutYouErrors, heightInCm } from '../utils/aboutYou';
import { focusInvalid } from '../utils/focusInvalid';
import { formatNumber } from '../utils/formatNumber';

import { MacroForm } from './calculators/MacroConfigurator';
import { Select } from '@/components/ui/select';
import { NumberInput } from '@/components/ui/number-input';

/** The meals go one by one: on a second try, those of the first are already there. */
async function addMealUnlessThere(name: string) {
  try {
    await api.post('/nutrition/meals', { name, icon: '' });
  } catch (err) {
    const status = (err as { response?: { status?: number } } | null)?.response?.status;
    if (status !== 400 && status !== 409) throw err;
    const { data } = await api.get<{ name: string }[]>('/nutrition/meals');
    if (!data.some((meal) => meal.name === name)) throw err;
  }
}

interface OnboardingForm extends MacroForm {
  /** Empty while the coach's invitation does not say it and it has not been picked. */
  sex: 'M' | 'F' | '';
  age: string;
  heightCm: string;
  activityFactor: string;
}

const EMPTY_FORM: OnboardingForm = {
  sex: 'M',
  age: '',
  heightCm: '',
  startWeight: '',
  goalWeight: '',
  activityFactor: '1.2',
  kcal: 2000,
  macroStrategy: 'BALANCED',
  customProteinGrams: '',
  customFatGrams: '',
  customCarbsGrams: '',
  customProteinPct: '',
  customFatPct: '',
  customCarbsPct: '',
};

/** The pace of whoever does not go through the plan, where the deadline is chosen. */
const USUAL_PACE = 0.5;

/** What has been answered so far, to survive a reload; it goes on finishing and with the session. */
interface Answers {
  step: number;
  role: 'user' | 'coach';
  modules: AppModules;
  form: OnboardingForm;
  weeklyGoal: number;
  stepGoal?: number;
  mealOption: 'default' | 'custom';
  customMealsCount: number;
  reviewing: boolean;
  /** What the coach had filled in is already in the form, maybe corrected since. */
  prefilled: boolean;
}

/** Whether the coach filled in everything «Sobre ti» asks for: only then it can be skipped. */
const knowsAboutYou = (profile: InvitationProfile, withPlan: boolean) =>
  profile.activityFactor != null &&
  Object.keys(
    aboutYouErrors(
      {
        sex: profile.sex ?? '',
        age: String(profile.age ?? ''),
        heightCm: String(profile.heightCm ?? ''),
        startWeight: profile.startWeight ?? '',
        goalWeight: profile.goalWeight ?? '',
      },
      withPlan,
    ),
  ).length === 0;

const isAnswers = (value: unknown): value is Answers => {
  if (!value || typeof value !== 'object') return false;
  const answers = value as Partial<Answers>;
  return (
    typeof answers.step === 'number' &&
    typeof answers.weeklyGoal === 'number' &&
    typeof answers.customMealsCount === 'number' &&
    !!answers.form &&
    Object.keys(EMPTY_FORM).every((field) => field in answers.form!)
  );
};

export default function OnboardingScreen({
  onComplete,
}: {
  /** Called once saved; with a path when the app should open there instead of reloading. */
  onComplete: (path?: string) => void;
}) {
  const { logout } = useAuth();
  const { read, keep } = useKept('onboarding', isAnswers);
  const [kept] = useState(read);
  const { step: reached, goTo, goBackTo, leave } = useOnboardingSteps(kept?.step ?? 0);
  // Quien llega con un enlace de invitación es atleta: no le preguntamos si es entrenador.
  // También si ya tenía sesión y abrió el enlace directamente (no se guarda el token pendiente).
  const [invited] = useState(
    () => peekPendingInvitation() !== null || window.location.pathname.startsWith('/invitacion'),
  );
  const [invitationToken] = useState(
    () => peekPendingInvitation() ?? invitationTokenFrom(window.location),
  );
  // Si el entrenador ya rellenó sus datos al invitarle, el atleta solo tiene que confirmar.
  const invitation = useInvitationPreview(invitationToken, invited);
  const prefill = invitation.data?.profile ?? null;
  const [appliedPrefill, setAppliedPrefill] = useState<InvitationProfile | null>(null);
  const [prefilled, setPrefilled] = useState(kept?.prefilled ?? false);
  const [reviewing, setReviewing] = useState(kept?.reviewing ?? false);
  const [role, setRole] = useState<'user' | 'coach'>(kept?.role ?? 'user');
  const [modules, setModules] = useState<AppModules>(normalizeModules(kept?.modules));
  // El entrenador no rellena «Sobre ti» ni el plan: entra directo a gestionar atletas.
  // Coach mode is invite-only: without access the coach asks for it here instead.
  const coachProfile = useCoachProfile(!invited && role === 'coach');
  const coachClosed = !invited && role === 'coach' && coachProfile.data?.access === false;
  const isCoach = !invited && role === 'coach';
  const withNutrition = !isCoach && hasNutrition(modules);
  const [form, setForm] = useState<OnboardingForm>(kept?.form ?? EMPTY_FORM);
  const [weeklyGoal, setWeeklyGoal] = useState(kept?.weeklyGoal ?? USUAL_PACE);
  const [stepGoal, setStepGoal] = useState(kept?.stepGoal ?? 0);

  if (prefill && prefill !== appliedPrefill && !(prefilled && appliedPrefill === null)) {
    setAppliedPrefill(prefill);
    setPrefilled(true);
    setForm((f) => ({
      ...f,
      sex: prefill.sex ?? '',
      age: prefill.age != null ? String(prefill.age) : f.age,
      heightCm: prefill.heightCm != null ? String(prefill.heightCm) : f.heightCm,
      startWeight: prefill.startWeight != null ? String(prefill.startWeight) : f.startWeight,
      goalWeight: prefill.goalWeight != null ? String(prefill.goalWeight) : f.goalWeight,
      activityFactor:
        prefill.activityFactor != null ? String(prefill.activityFactor) : f.activityFactor,
    }));
    if (prefill.appModules) setModules(normalizeModules(prefill.appModules));
  }
  // Lo que se contestó en la pantalla de permisos, que sale antes que esta (ConsentGate).
  const healthAllowed = useConsents().data?.consents?.HEALTH_DATA?.granted !== false;
  // Forward again after changing an earlier answer: only as far as the answers there are now lead.
  const lastStep =
    isCoach || !healthAllowed
      ? 0
      : !withNutrition || Object.keys(aboutYouErrors(form, true)).length > 0
        ? 1
        : 4;
  const step = Math.min(reached, lastStep);
  const goBack = () => goBackTo(step - 1);
  const quickStart =
    healthAllowed &&
    invited &&
    prefill !== null &&
    knowsAboutYou(prefill, withNutrition) &&
    !reviewing &&
    step === 0;

  const [mealOption, setMealOption] = useState<'default' | 'custom'>(kept?.mealOption ?? 'default');
  const [customMealsCount, setCustomMealsCount] = useState<number>(kept?.customMealsCount ?? 3);

  const answers = JSON.stringify({
    step,
    role,
    modules,
    form,
    weeklyGoal,
    stepGoal,
    mealOption,
    customMealsCount,
    reviewing,
    prefilled,
  } satisfies Answers);
  const keepRef = useRef(keep);
  useEffect(() => {
    keepRef.current(JSON.parse(answers) as Answers);
  }, [answers]);

  const [loading, setLoading] = useState(false);
  // Said once a step has been sent with something wrong; from then on, as it is typed.
  const [checking, setChecking] = useState({ about: false, macros: false });
  const aboutWrong = checking.about ? aboutYouErrors(form, withNutrition) : {};

  const handleNextStep = (e: React.FormEvent) => {
    e.preventDefault();
    goTo(step + 1);
  };

  const handleAboutYou = (e: React.FormEvent) => {
    e.preventDefault();
    const about = { ...form, heightCm: heightInCm(form.heightCm) };
    setForm(about);
    const isWrong = Object.keys(aboutYouErrors(about, withNutrition)).length > 0;
    setChecking((now) => ({ ...now, about: isWrong }));
    if (isWrong) {
      focusInvalid('form');
      return;
    }
    if (withNutrition) goTo(2);
    else void save(false, about.heightCm);
  };

  const handleSavePlan = (kcal: number, goalWeight: string, pace: number, steps: number) => {
    setForm({ ...form, kcal, goalWeight });
    setWeeklyGoal(pace);
    setStepGoal(steps);
    goTo(4);
  };

  // Sin nutrición no pasamos por el plan: guardamos el mantenimiento estimado como referencia.
  const maintenanceKcal = (heightCm: string) => {
    const weight = parseNumber(form.startWeight);
    const height = parseNumber(heightCm);
    const age = parseNumber(form.age);
    const bmr = form.sex && weight && height && age ? calcBmr(form.sex, weight, height, age) : null;
    if (!bmr) return 2000;
    return Math.round(calcTdee(bmr, parseNumber(form.activityFactor) || 1.2));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step === 4) {
      const isWrong = Object.keys(macroErrors(form)).length > 0;
      setChecking((now) => ({ ...now, macros: isWrong }));
      if (isWrong) {
        focusInvalid('form');
        return;
      }
      const goals = macroGoals(form);
      const pctError =
        goals.customProteinPct !== undefined &&
        macroPercentagesError(goals.customProteinPct, goals.customFatPct, goals.customCarbsPct);
      if (pctError) {
        toast.error(pctError);
        return;
      }
    }
    await save(false);
  };

  // Atajo del atleta invitado con datos ya rellenados: calorías de mantenimiento y comidas por
  // defecto; su entrenador le fija los objetivos después.
  const handleQuickStart = async (e: React.FormEvent) => {
    e.preventDefault();
    await save(true);
  };

  const save = async (quick: boolean, heightCm = form.heightCm) => {
    setLoading(true);

    try {
      // El backend exige un plan básico; para el entrenador guardamos uno neutro y solo entreno
      // (sin seguimiento corporal, así no se registra ningún peso). Lo puede completar en Ajustes.
      // Sin el permiso de datos de salud no se guarda ninguno: ni peso, ni altura, ni edad, ni sexo.
      const payload =
        !isCoach && !healthAllowed
          ? {
              kcal: 2000,
              macroStrategy: form.macroStrategy,
              weeklyGoal: 0,
              startDate: getLocalDateString(),
              appModules: modules,
            }
          : isCoach
            ? {
                weeklyGoal: 0,
                kcal: 2000,
                startDate: getLocalDateString(),
                appModules: 'TRAINING' satisfies AppModules,
              }
            : {
                sex: form.sex,
                age: parseInt(form.age) || null,
                heightCm: Math.round(Number(heightCm)) || null,
                startWeight: parseFloat(String(form.startWeight)) || null,
                goalWeight: parseFloat(String(form.goalWeight)) || null,
                activityFactor: parseFloat(form.activityFactor),
                ...(withNutrition && !quick
                  ? { ...macroGoals(form), stepGoal }
                  : { kcal: maintenanceKcal(heightCm), macroStrategy: form.macroStrategy }),
                weeklyGoal: withNutrition && !quick ? weeklyGoal : USUAL_PACE,
                startDate: getLocalDateString(),
                appModules: modules,
              };
      await api.put('/settings', payload);

      if (quick || mealOption === 'default') {
        await api.post('/nutrition/meals/reset');
      } else {
        for (let i = 1; i <= customMealsCount; i++) {
          await addMealUnlessThere(`Comida ${i}`);
        }
      }

      keep(null);
      await leave();
      if (isCoach) {
        try {
          await api.post('/coach/profile');
          toast.success('¡Listo! Ya puedes invitar a tus atletas.');
          onComplete('/entrenador');
          return;
        } catch {
          toast.error(
            'Tu cuenta está lista, pero no se pudo activar el modo entrenador. Actívalo desde Entrenador.',
          );
        }
      } else {
        toast.success('¡Configuración completada!');
      }
      onComplete(invited && invitationToken ? invitationPath(invitationToken) : undefined);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Error al guardar configuración inicial'));
      console.error(
        'Error al guardar configuración inicial:',
        err instanceof Error ? err.message : String(err),
      );
      setLoading(false);
    }
  };

  return (
    <div
      className="onboarding"
      style={{
        // body tiene overflow:hidden: esta pantalla tiene que desplazarse por sí misma.
        height: '100dvh',
        overflowY: 'auto',
        overscrollBehaviorY: 'contain',
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--bg-main)',
        color: 'var(--text-primary)',
        padding: '1.5rem',
      }}
    >
      <div
        style={{
          background: 'var(--bg-card)',
          padding: '2rem',
          borderRadius: '24px',
          border: '1px solid var(--border-medium, rgba(255, 255, 255, 0.1))',
          boxShadow: 'var(--shadow-md)',
          width: '100%',
          maxWidth: '420px',
          // margin:auto centra la tarjeta sin recortar su parte superior cuando no cabe.
          margin: 'auto',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '0.75rem' }}>
          <button
            type="button"
            onClick={() => void logout()}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--text-secondary, #94a3b8)',
              fontSize: '0.85rem',
              cursor: 'pointer',
              padding: '0.25rem 0.5rem',
              minHeight: '44px',
            }}
          >
            ← Volver al login
          </button>
        </div>
        {quickStart && invitation.data ? (
          <PrefilledStart
            coachName={personName(invitation.data.coach)}
            profile={prefill}
            modules={modules}
            loading={loading}
            onConfirm={handleQuickStart}
            onReview={() => setReviewing(true)}
          />
        ) : step === 0 ? (
          <form
            onSubmit={isCoach || !healthAllowed ? handleSubmit : handleNextStep}
            style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}
          >
            <div style={{ textAlign: 'center' }}>
              <h2 style={{ fontSize: '1.5rem', fontWeight: 700, margin: '0 0 0.5rem 0' }}>
                Bienvenido a Ascension
              </h2>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', margin: 0 }}>
                Cuéntanos cómo la vas a usar. Puedes cambiarlo luego en Ajustes.
              </p>
            </div>

            {!invited && (
              <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
                <legend className="form-label" style={{ marginBottom: '0.5rem' }}>
                  ¿Quién eres?
                </legend>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                  {(
                    [
                      { value: 'user', label: 'Entreno yo', icon: <User size={18} aria-hidden /> },
                      {
                        value: 'coach',
                        label: 'Soy entrenador',
                        icon: <Users size={18} aria-hidden />,
                      },
                    ] as const
                  ).map((o) => (
                    <label
                      key={o.value}
                      className="onboarding-option"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.5rem',
                      }}
                    >
                      <input
                        type="radio"
                        name="onboarding-role"
                        value={o.value}
                        checked={role === o.value}
                        onChange={() => setRole(o.value)}
                        className="sr-only"
                      />
                      {o.icon}
                      <span style={{ fontWeight: 600 }}>{o.label}</span>
                    </label>
                  ))}
                </div>
                {role === 'coach' && coachClosed && (
                  <div style={{ marginTop: '0.75rem' }}>
                    <CoachAccessRequest
                      after={
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => setRole('user')}
                        >
                          Mientras, empezar con mi propio entreno
                        </button>
                      }
                    />
                  </div>
                )}
                {role === 'coach' && !coachClosed && (
                  <p
                    style={{
                      color: 'var(--text-secondary)',
                      fontSize: '0.85rem',
                      marginTop: '0.5rem',
                    }}
                  >
                    Esta cuenta será solo de entrenador. Para llevar tu propio entreno o tu
                    nutrición, usa otra cuenta.
                  </p>
                )}
              </fieldset>
            )}

            {!isCoach && (
              <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
                <legend className="form-label" style={{ marginBottom: '0.5rem' }}>
                  ¿Qué quieres llevar en la app?
                </legend>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {APP_MODULE_OPTIONS.map((o) => (
                    <label key={o.value} className="onboarding-option">
                      <input
                        type="radio"
                        name="onboarding-modules"
                        value={o.value}
                        checked={modules === o.value}
                        onChange={() => setModules(o.value)}
                        className="sr-only"
                      />
                      <span style={{ fontWeight: 600, display: 'block' }}>{o.label}</span>
                      <span style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                        {o.description}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}

            {!isCoach && !healthAllowed && (
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', margin: 0 }}>
                No has dado permiso para guardar datos de salud, así que no te pedimos peso, altura
                ni edad. Puedes activarlo cuando quieras en Ajustes &gt; Datos y cuenta.
              </p>
            )}

            {!coachClosed && (
              <button
                type="submit"
                className="btn btn-primary"
                disabled={loading || (isCoach && coachProfile.isPending)}
                style={{ width: '100%', padding: '0.875rem' }}
              >
                {isCoach || !healthAllowed ? (loading ? 'Guardando…' : 'Empezar') : 'Continuar'}
              </button>
            )}
          </form>
        ) : step === 1 ? (
          <>
            <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
              <h2 style={{ fontSize: '1.5rem', fontWeight: 700, margin: '0 0 0.5rem 0' }}>
                Sobre ti
              </h2>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', margin: 0 }}>
                Unos datos básicos para calcular tu gasto y tus marcas relativas.
              </p>
            </div>

            <form
              onSubmit={handleAboutYou}
              noValidate
              style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}
            >
              <div style={{ display: 'flex', gap: '1rem' }}>
                <div className="form-group" style={{ flex: 1, marginBottom: 0 }}>
                  <label
                    htmlFor="onboarding-screen-sexo"
                    className="form-label"
                    style={{ display: 'flex', alignItems: 'center', gap: '4px' }}
                  >
                    <User size={14} /> Sexo
                  </label>
                  <Select
                    id="onboarding-screen-sexo"
                    className="form-input"
                    value={form.sex}
                    onChange={(e) => setForm({ ...form, sex: e.target.value as 'M' | 'F' })}
                    aria-invalid={aboutWrong.sex ? true : undefined}
                  >
                    {!form.sex && <option value="">Elige</option>}
                    <option value="M">Hombre</option>
                    <option value="F">Mujer</option>
                  </Select>
                  {aboutWrong.sex && <p className="food-field-error">{aboutWrong.sex}</p>}
                </div>
                <div className="form-group" style={{ flex: 1, marginBottom: 0 }}>
                  <label htmlFor="onboarding-screen-edad" className="form-label">
                    Edad
                  </label>
                  <input
                    id="onboarding-screen-edad"
                    type="number"
                    inputMode="numeric"
                    required
                    className="form-input"
                    value={form.age}
                    onChange={(e) => setForm({ ...form, age: e.target.value })}
                    aria-invalid={aboutWrong.age ? true : undefined}
                  />
                  {aboutWrong.age && <p className="food-field-error">{aboutWrong.age}</p>}
                </div>
              </div>

              <div style={{ display: 'flex', gap: '1rem' }}>
                <div className="form-group" style={{ flex: 1, marginBottom: 0 }}>
                  <label htmlFor="onboarding-screen-altura-cm" className="form-label">
                    Altura (cm)
                  </label>
                  <DecimalTextInput
                    id="onboarding-screen-altura-cm"
                    required
                    className="form-input"
                    value={form.heightCm}
                    onChange={(next) => setForm({ ...form, heightCm: next })}
                    onBlur={() => setForm((f) => ({ ...f, heightCm: heightInCm(f.heightCm) }))}
                    aria-invalid={aboutWrong.heightCm ? true : undefined}
                  />
                  {aboutWrong.heightCm && <p className="food-field-error">{aboutWrong.heightCm}</p>}
                </div>
              </div>

              <div style={{ display: 'flex', gap: '1rem' }}>
                <div className="form-group" style={{ flex: 1, marginBottom: 0 }}>
                  <label
                    htmlFor="onboarding-screen-peso-inicial-kg"
                    className="form-label"
                    style={{ display: 'flex', alignItems: 'center', gap: '4px' }}
                  >
                    <Scale size={14} /> Peso inicial (kg)
                  </label>
                  <DecimalTextInput
                    id="onboarding-screen-peso-inicial-kg"
                    required
                    className="form-input"
                    value={form.startWeight}
                    onChange={(next) => setForm({ ...form, startWeight: next })}
                    aria-invalid={aboutWrong.startWeight ? true : undefined}
                  />
                  {aboutWrong.startWeight && (
                    <p className="food-field-error">{aboutWrong.startWeight}</p>
                  )}
                </div>
                <div className="form-group" style={{ flex: 1, marginBottom: 0 }}>
                  <label htmlFor="onboarding-screen-peso-objetivo-kg" className="form-label">
                    Peso objetivo (kg)
                  </label>
                  <DecimalTextInput
                    id="onboarding-screen-peso-objetivo-kg"
                    required
                    className="form-input"
                    value={form.goalWeight}
                    onChange={(next) => setForm({ ...form, goalWeight: next })}
                    aria-invalid={aboutWrong.goalWeight ? true : undefined}
                  />
                  {aboutWrong.goalWeight && (
                    <p className="food-field-error">{aboutWrong.goalWeight}</p>
                  )}
                </div>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label
                  htmlFor="onboarding-screen-actividad"
                  className="form-label"
                  style={{ display: 'flex', alignItems: 'center', gap: '4px' }}
                >
                  <Activity size={14} /> Actividad
                </label>
                <Select
                  id="onboarding-screen-actividad"
                  className="form-input"
                  value={form.activityFactor}
                  onChange={(e) => setForm({ ...form, activityFactor: e.target.value })}
                >
                  <option value="1.2">Sedentario</option>
                  <option value="1.375">Ligero</option>
                  <option value="1.55">Moderado</option>
                  <option value="1.725">Alto</option>
                  <option value="1.9">Muy alto</option>
                </Select>
              </div>

              <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={goBack}
                  style={{ flex: 1, padding: '0.875rem' }}
                >
                  Atrás
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={loading}
                  style={{ flex: 2, padding: '0.875rem' }}
                >
                  {withNutrition ? 'Continuar' : loading ? 'Guardando…' : 'Empezar'}
                </button>
              </div>
            </form>
          </>
        ) : step === 2 ? (
          <>
            <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
              <h2 style={{ fontSize: '1.5rem', fontWeight: 700, margin: '0 0 0.5rem 0' }}>
                Configura tus Comidas
              </h2>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', margin: 0 }}>
                ¿Cuántas comidas haces al día normalmente?
              </p>
            </div>

            <form
              onSubmit={handleNextStep}
              style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}
            >
              <fieldset
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.5rem',
                  border: 0,
                  padding: 0,
                  margin: 0,
                }}
              >
                <legend className="sr-only">Tus comidas</legend>
                {(
                  [
                    {
                      value: 'default',
                      label: 'Por defecto (Recomendado)',
                      description: '4 comidas: Desayuno, Comida, Cena y Snacks.',
                    },
                    {
                      value: 'custom',
                      label: 'Personalizado',
                      description:
                        'Elige el número de comidas y las llamaremos "Comida 1", "Comida 2", etc.',
                    },
                  ] as const
                ).map((o) => (
                  <label key={o.value} className="onboarding-option">
                    <input
                      type="radio"
                      name="onboarding-meals"
                      value={o.value}
                      checked={mealOption === o.value}
                      onChange={() => setMealOption(o.value)}
                      className="sr-only"
                    />
                    <span style={{ fontWeight: 600, display: 'block' }}>{o.label}</span>
                    <span style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                      {o.description}
                    </span>
                  </label>
                ))}
              </fieldset>
              {mealOption === 'custom' && (
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label htmlFor="onboarding-screen-numero-comidas" className="form-label">
                    Número de comidas
                  </label>
                  <NumberInput
                    id="onboarding-screen-numero-comidas"
                    className="form-input"
                    value={customMealsCount}
                    onValueChange={(n) =>
                      setCustomMealsCount(Math.min(10, Math.max(1, Math.round(n))))
                    }
                    min={1}
                    max={10}
                    style={{ width: '100px' }}
                  />
                </div>
              )}

              <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={goBack}
                  style={{ flex: 1, padding: '0.875rem' }}
                >
                  Atrás
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  style={{ flex: 2, padding: '0.875rem' }}
                >
                  Continuar
                </button>
              </div>
            </form>
          </>
        ) : step === 3 ? (
          <>
            <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
              <h2 style={{ fontSize: '1.5rem', fontWeight: 700, margin: '0 0 0.5rem 0' }}>
                {
                  {
                    lose: 'Plan para perder peso',
                    maintain: 'Plan para mantener tu peso',
                    gain: 'Plan para ganar peso',
                  }[
                    weightGoal(parseNumber(form.startWeight), parseNumber(form.goalWeight)) ??
                      'lose'
                  ]
                }
              </h2>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', margin: 0 }}>
                Ajusta tu plazo y actividad diaria para calcular tus calorías.
              </p>
            </div>

            <WeightLossPlan
              initialWeightKg={String(form.startWeight)}
              initialGoalWeight={String(form.goalWeight)}
              age={form.age}
              heightCm={form.heightCm}
              sex={form.sex as 'M' | 'F'}
              activityFactor={form.activityFactor}
              onSave={handleSavePlan}
              saveButtonText="Guardar y continuar"
            />

            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={goBack}
                style={{ width: '100%', padding: '0.875rem' }}
              >
                Atrás
              </button>
            </div>
          </>
        ) : (
          <>
            <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
              <h2 style={{ fontSize: '1.5rem', fontWeight: 700, margin: '0 0 0.5rem 0' }}>
                Estrategia de macros
              </h2>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', margin: 0 }}>
                Elige cómo quieres repartir tus {formatNumber(Number(form.kcal))} kcal.
              </p>
            </div>

            <form
              onSubmit={handleSubmit}
              style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}
            >
              <MacroConfigurator
                form={form}
                setForm={setForm as unknown as React.Dispatch<React.SetStateAction<MacroForm>>}
                wrong={checking.macros ? macroErrors(form) : undefined}
              />

              <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={goBack}
                  style={{ flex: 1, padding: '0.875rem' }}
                >
                  Atrás
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  style={{ flex: 2, padding: '0.875rem' }}
                  disabled={loading}
                >
                  {loading ? 'Guardando…' : 'Finalizar y empezar'}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

const ACTIVITY_LABELS: Record<string, string> = {
  '1.2': 'Sedentario',
  '1.375': 'Ligero',
  '1.55': 'Moderado',
  '1.725': 'Alto',
  '1.9': 'Muy alto',
};

function PrefilledStart({
  coachName,
  profile,
  modules,
  loading,
  onConfirm,
  onReview,
}: {
  coachName: string;
  profile: InvitationProfile;
  modules: AppModules;
  loading: boolean;
  onConfirm: (e: React.FormEvent) => void;
  onReview: () => void;
}) {
  const rows = [
    profile.sex && ['Sexo', profile.sex === 'M' ? 'Hombre' : 'Mujer'],
    profile.age != null && ['Edad', `${profile.age} años`],
    profile.heightCm != null && ['Altura', `${profile.heightCm} cm`],
    profile.startWeight != null && ['Peso', `${formatNumber(profile.startWeight, 1)} kg`],
    profile.goalWeight != null && ['Objetivo', `${formatNumber(profile.goalWeight, 1)} kg`],
    profile.activityFactor != null && [
      'Actividad',
      ACTIVITY_LABELS[String(profile.activityFactor)] ?? String(profile.activityFactor),
    ],
    ['Usarás', APP_MODULE_OPTIONS.find((o) => o.value === modules)?.label ?? 'Todo'],
  ].filter((row): row is [string, string] => Array.isArray(row));

  return (
    <form onSubmit={onConfirm} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div style={{ textAlign: 'center' }}>
        <h2 style={{ fontSize: '1.5rem', fontWeight: 700, margin: '0 0 0.5rem 0' }}>
          Bienvenido a Ascension
        </h2>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', margin: 0 }}>
          {coachName} ya ha rellenado tus datos. Revísalos y empieza.
        </p>
      </div>
      <dl
        style={{
          display: 'grid',
          gridTemplateColumns: 'auto 1fr',
          gap: '0.5rem 1rem',
          margin: 0,
        }}
      >
        {rows.map(([label, value]) => (
          <div key={label} style={{ display: 'contents' }}>
            <dt style={{ color: 'var(--text-secondary)' }}>{label}</dt>
            <dd style={{ margin: 0, fontWeight: 600 }}>{value}</dd>
          </div>
        ))}
      </dl>
      <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', margin: 0 }}>
        Tu entrenador te pautará el plan. Puedes cambiar estos datos cuando quieras en Ajustes.
      </p>
      <div style={{ display: 'flex', gap: '0.5rem' }}>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={onReview}
          style={{ flex: 1, padding: '0.875rem' }}
        >
          Cambiar datos
        </button>
        <button
          type="submit"
          className="btn btn-primary"
          disabled={loading}
          style={{ flex: 2, padding: '0.875rem' }}
        >
          {loading ? 'Guardando…' : 'Empezar'}
        </button>
      </div>
    </form>
  );
}
