import { MAX_STEPS } from '../utils/trackingMutations';
import { formatNumber } from '../utils/formatNumber';
import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChefHat, Footprints, Activity, Pencil } from 'lucide-react';
import { addDaysToDateString, getLocalDateString } from '../utils/dateHelper';
import { settingsQuery, weeklyMetricQuery, weightDashboardQuery } from '../lib/queries';
import { DecimalTextInput } from '../components/ui/decimal-input';
import CalculatorCard from '../components/calculators/CalculatorCard';
import NutritionCalculators from '../components/calculators/NutritionCalculators';
import AiNutritionChef from '../components/utilities/AiNutritionChef';
import { useCoachProfile } from '../lib/coach/api';
import { CoachPageHeader } from '../components/coach/CoachPageHeader';
import { calculateWeyandSteps, calculateWeyandMetabolic } from '../utils/fitnessCalculators';
import '../styles/utilities.css';

const kcalFmt = { format: (n: number) => formatNumber(Math.round(n)) };
const vo2Fmt = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });

/** What the profile already knows, in one line; tapping it opens its fields. */
function Known({ text, onEdit }: { text: string; onEdit: () => void }) {
  return (
    <button type="button" className="calc-known" onClick={onEdit}>
      {text} <Pencil size={14} aria-label="Cambiar" />
    </button>
  );
}

export default function UtilitiesPage() {
  const [weight1, setWeight1] = useState('');
  const [steps, setSteps] = useState('');

  const [weight2, setWeight2] = useState('');
  const [height, setHeight] = useState('173');
  const [distance, setDistance] = useState('');
  const [minutes, setMinutes] = useState('');
  const [seconds, setSeconds] = useState('');

  // A coach works out figures for an athlete, so nothing is filled in from the coach's own data.
  const profile = useCoachProfile();
  const coach = profile.data?.coach === true;
  // Until it is known who this is there is nothing to fill in; without an answer it is not waited for.
  const own =
    !coach && (!profile.isPending || profile.fetchStatus === 'paused' || profile.failureCount > 0);
  const dashboard = useQuery({ ...weightDashboardQuery, enabled: own });
  const settings = useQuery({ ...settingsQuery, enabled: own });
  // The menu and the entry screen may have left them in the cache.
  const dashboardData = own ? dashboard.data : undefined;
  const settingsData = own ? settings.data : undefined;

  useEffect(() => {
    if (dashboardData?.currentWeight) {
      setWeight1(dashboardData.currentWeight.toString());
      setWeight2(dashboardData.currentWeight.toString());
    }
  }, [dashboardData?.currentWeight]);

  useEffect(() => {
    if (settingsData?.heightCm) {
      setHeight(String(settingsData.heightCm));
    }
  }, [settingsData?.heightCm]);

  const steppedWeeks = useQuery({ ...weeklyMetricQuery('steps'), enabled: own });
  const stepWeeks = own ? steppedWeeks.data : undefined;
  const stepsToday = stepWeeks
    ?.flatMap((week) =>
      week.days.map((value, i) => ({ value, date: addDaysToDateString(week.weekStart, i) })),
    )
    .find((day) => day.date === getLocalDateString())?.value;
  useEffect(() => {
    if (stepsToday) setSteps(String(Math.round(stepsToday)));
  }, [stepsToday]);

  const ownWeight = dashboardData?.currentWeight;
  const [editing, setEditing] = useState(false);

  // Calculations 1: Gasto por Pasos (Weyand)
  const numWeight1 = parseFloat(weight1) || 0;
  const numSteps = parseInt(steps, 10) || 0;
  const calc1Result = calculateWeyandSteps({ weightKg: numWeight1, steps: numSteps });

  // Calculations 2: Gasto Metabólico por Tiempo (VO2)
  const numWeight2 = parseFloat(weight2) || 0;
  const numHeight = (parseFloat(height) || 0) / 100;
  const numDistance = (parseFloat(distance) || 0) * 1000;
  const numMinutes = parseInt(minutes || '0', 10);
  const numSeconds = parseInt(seconds || '0', 10);
  const totalSeconds = numMinutes * 60 + numSeconds;

  // A slip in the figures is not a result: nobody runs at over 40 km/h, or for more than a day.
  const odd =
    (totalSeconds > 0 && numDistance > totalSeconds * 11) ||
    numMinutes < 0 ||
    numMinutes > 1440 ||
    numSeconds < 0 ||
    numSeconds > 59 ||
    (numHeight > 0 && (numHeight < 1 || numHeight > 2.5)) ||
    (numWeight2 > 0 && (numWeight2 < 25 || numWeight2 > 350));
  const metabolicResult = calculateWeyandMetabolic({
    weightKg: numWeight2,
    heightM: numHeight,
    distanceM: numDistance,
    totalSeconds: odd ? 0 : totalSeconds,
  });

  return (
    <div className={coach ? 'coach-page coach-workspace coach-utilities util-page' : 'util-page'}>
      {coach ? (
        <CoachPageHeader title="Utilidades" />
      ) : (
        <header className="util-head">
          <h1 className="page-title-desktop">Utilidades</h1>
        </header>
      )}

      {!coach && (
        <section className="util-section">
          <CalculatorCard
            title="Recetas con tus macros"
            icon={<ChefHat size={18} />}
            defaultOpen={false}
          >
            <AiNutritionChef />
          </CalculatorCard>
        </section>
      )}
      <section className="util-section">
        <div className="util-cards">
          {/* Calculator 1: Steps */}
          <CalculatorCard
            title="Calorías por pasos"
            icon={<Footprints size={18} />}
            defaultOpen={false}
          >
            <div role="status" aria-live="polite" className="util-result">
              <span className="util-result-label">Calorías quemadas</span>
              <span className="util-result-value tabular-nums">
                {calc1Result > 0 ? kcalFmt.format(calc1Result) : '—'} <small>kcal</small>
              </span>
            </div>
            <div className="calc-fields">
              <div className="form-group">
                <label className="form-label" htmlFor="calc-steps-total">
                  Pasos totales
                </label>
                <input
                  id="calc-steps-total"
                  inputMode="numeric"
                  autoComplete="off"
                  className="form-input"
                  value={steps && formatNumber(Number(steps))}
                  onChange={(e) => {
                    const typed = e.target.value.replace(/\D/g, '');
                    if (Number(typed) <= MAX_STEPS) setSteps(typed);
                  }}
                  placeholder="10.000"
                />
              </div>
              {ownWeight && !editing ? (
                <Known text={`${formatNumber(ownWeight, 1)} kg`} onEdit={() => setEditing(true)} />
              ) : (
                <div className="form-group">
                  <label className="form-label" htmlFor="calc-weight-steps">
                    Peso corporal (kg)
                  </label>
                  <DecimalTextInput
                    id="calc-weight-steps"
                    className="form-input"
                    value={weight1}
                    onChange={setWeight1}
                    placeholder="80,5"
                  />
                </div>
              )}
            </div>
          </CalculatorCard>

          {/* Calculator 2: Metabolic */}
          <CalculatorCard
            title="Calorías por carrera o caminata"
            icon={<Activity size={18} />}
            defaultOpen={false}
          >
            <div role="status" aria-live="polite" className="util-result">
              <span className="util-result-label">Calorías quemadas</span>
              <span className="util-result-value tabular-nums">
                {metabolicResult.kcal > 0 ? kcalFmt.format(metabolicResult.kcal) : '—'}{' '}
                <small>kcal</small>
              </span>
              {odd && <span className="util-result-note">Esos datos no cuadran. Revísalos.</span>}
              {metabolicResult.vo2 > 0 && (
                <span className="util-result-note tabular-nums">
                  Consumo de oxígeno (VO2): {vo2Fmt.format(metabolicResult.vo2)} ml/kg/min
                </span>
              )}
            </div>
            <div className="calc-fields">
              <div className="form-group calc-field-wide">
                <label className="form-label" htmlFor="calc-metabolic-distance">
                  Distancia (km)
                </label>
                <DecimalTextInput
                  id="calc-metabolic-distance"
                  className="form-input"
                  value={distance}
                  onChange={setDistance}
                  placeholder="5"
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="calc-metabolic-minutes">
                  Tiempo (min)
                </label>
                <input
                  id="calc-metabolic-minutes"
                  type="number"
                  inputMode="numeric"
                  className="form-input"
                  value={minutes}
                  onChange={(e) => setMinutes(e.target.value)}
                  placeholder="0"
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="calc-metabolic-seconds">
                  Tiempo (seg)
                </label>
                <input
                  id="calc-metabolic-seconds"
                  type="number"
                  inputMode="numeric"
                  className="form-input"
                  value={seconds}
                  onChange={(e) => setSeconds(e.target.value)}
                  placeholder="0"
                />
              </div>
              {ownWeight && settingsData?.heightCm && !editing ? (
                <Known
                  text={`${formatNumber(ownWeight, 1)} kg · ${settingsData.heightCm} cm`}
                  onEdit={() => setEditing(true)}
                />
              ) : (
                <>
                  <div className="form-group">
                    <label className="form-label" htmlFor="calc-metabolic-weight">
                      Peso (kg)
                    </label>
                    <DecimalTextInput
                      id="calc-metabolic-weight"
                      className="form-input"
                      value={weight2}
                      onChange={setWeight2}
                      placeholder="80,5"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="calc-metabolic-height">
                      Altura (cm)
                    </label>
                    <DecimalTextInput
                      id="calc-metabolic-height"
                      className="form-input"
                      value={height}
                      onChange={setHeight}
                      placeholder="173"
                    />
                  </div>
                </>
              )}
            </div>
          </CalculatorCard>
        </div>
      </section>
      <section className="util-section">
        <NutritionCalculators own={own} coach={coach} />
      </section>
      <p className="util-disclaimer">Estimaciones orientativas; no sustituyen a un profesional.</p>
    </div>
  );
}
