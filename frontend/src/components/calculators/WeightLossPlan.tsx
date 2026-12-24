import { formatNumber } from '../../utils/formatNumber';
import { readWeightPlan, persistWeightPlan } from '../../utils/weightPlanPreferences';
import { readDecimal, showDecimal } from '../../utils/decimalText';
import { useState, useMemo, type CSSProperties } from 'react';
import { Footprints, Utensils } from 'lucide-react';
import {
  KCAL_PER_KG_FAT,
  parseNumber,
  calcBmr,
  calcTdee,
  calcStepsFromKcal,
  calcStepsKcal,
} from '../../utils/nutritionCalculators';
import { MAINTAIN_MARGIN_KG, weightGoal } from '../../utils/weightGoal';
import { parseSafeWeight, WEIGHT_RANGE } from '../../utils/weightHelper';
import { LEAST_STEP_GOAL, lossPlan, MOST_STEPS, type PlanNotice } from '../../utils/weightLossPlan';
import '../../styles/weight-plan.css';

interface WeightLossPlanProps {
  initialWeightKg: string;
  initialGoalWeight: string;
  age: string;
  heightCm: string;
  sex: 'M' | 'F';
  activityFactor: string;

  /**
   * Meta y ritmo (kg por semana) de Datos personales. Con `onGoalChange` lo que se escribe aquí es
   * ese mismo dato: el plazo es el ritmo dicho en semanas, no otra cifra guardada aparte.
   */
  weeklyGoal?: string;
  onGoalChange?: (goal: { goalWeight?: string; weeklyGoal?: number }) => void;

  /** The daily steps saved in the account, 0 without any: the plan starts from them. */
  stepGoal?: number;
  onStepsChange?: (steps: number) => void;

  /** Con una pauta en vigor las calorías son las del entrenador, no las de esta cuenta. */
  coachKcal?: { training: number; rest: number } | null;
  /** With a coach's plan there is no split to take the steps from: their own goal is changed as it is. */
  ownSteps?: { value: number; onChange: (steps: number) => void };

  /**
   * Las calorías, la meta con la que se han calculado, el ritmo (kg por semana) y los pasos diarios
   * con los que cuentan; 0 si no cuentan con ninguno.
   */
  onSave?: (totalKcal: number, goalWeight: string, weeklyGoal: number, stepGoal: number) => void;
  saveButtonText?: string;
}

/** Above this what is gained is mostly fat. */
const MOST_SURPLUS = 500;

/** Never faster than asked: rounded up, the same deadline read back could fall short. */
const paceOf = (kgPerWeek: number) => Math.max(0.01, Math.floor(kgPerWeek * 100 + 1e-6) / 100);

/** What the coach's plan asks to eat, by type of day. */
function CoachKcal({ training, rest }: { training: number; rest: number }) {
  const days =
    training === rest
      ? [{ kcal: training, label: 'Pauta de tu entrenador' }]
      : [
          { kcal: training, label: 'Día de entreno' },
          { kcal: rest, label: 'Día de descanso' },
        ];
  return (
    <div className="plan-result plan-pair">
      {days.map(({ kcal, label }) => (
        <div key={label}>
          <div className="plan-result-value">
            {formatNumber(kcal)} <small>kcal</small>
          </div>
          <div className="plan-label">{label}</div>
        </div>
      ))}
    </div>
  );
}

export default function WeightLossPlan({
  initialWeightKg,
  initialGoalWeight,
  age,
  heightCm,
  sex,
  activityFactor,
  weeklyGoal,
  onGoalChange,
  stepGoal,
  onStepsChange,
  coachKcal,
  ownSteps,
  onSave,
  saveButtonText = 'Guardar y continuar',
}: WeightLossPlanProps) {
  const [savedPlan] = useState(readWeightPlan);

  const [typedGoal, setTypedGoal] = useState<string | null>(null);
  const goalWeight = onGoalChange ? initialGoalWeight : (typedGoal ?? initialGoalWeight);
  const [typedWeeks, setWeeks] = useState<string | null>(null);
  // What is being typed: the plan may ask for more, or allow less, and rewrote it at every key.
  const [typedSteps, setTypedSteps] = useState<string | null>(null);
  const [stepsPct, setStepsPct] = useState<number>(savedPlan.stepsPct ?? 50); // % of deficit from steps
  const [pickedSteps, setPickedSteps] = useState<number | null>(null);
  const steps = pickedSteps ?? (stepGoal || null);

  const pAge = parseNumber(age);
  const pHeight = parseNumber(heightCm);
  const pWeight = parseNumber(initialWeightKg);
  const pAct = parseNumber(activityFactor) || 1.2;

  const bmr = pWeight && pHeight && pAge ? calcBmr(sex, pWeight, pHeight, pAge) : null;
  const tdee = bmr ? calcTdee(bmr, pAct) : null;

  const outOfRange = !!goalWeight && parseSafeWeight(goalWeight) === null;
  const pGoal = parseSafeWeight(goalWeight);
  const pace = Math.abs(parseNumber(weeklyGoal ?? '') ?? 0);
  const paceWeeks =
    onGoalChange && pace && pWeight && pGoal ? Math.abs(pWeight - pGoal) / pace : null;
  const weeks =
    typedWeeks ??
    (paceWeeks ? String(Math.max(1, Math.round(paceWeeks))) : (savedPlan.weeks ?? '16'));
  // With the pace as it is, the sums use it exactly and not the rounded weeks.
  const pWeeks = typedWeeks === null && paceWeeks ? Math.max(1, paceWeeks) : parseNumber(weeks);

  const loss = useMemo(() => {
    if (!tdee || !bmr || !pWeight || !pGoal || !pHeight || !pWeeks || pWeeks < 1) return null;
    if (pGoal > pWeight - MAINTAIN_MARGIN_KG) return null;
    return lossPlan({
      weightKg: pWeight,
      goalKg: pGoal,
      weeks: pWeeks,
      tdee,
      bmr,
      sex,
      heightCm: pHeight,
      stepsPct,
      steps,
      coached: !!coachKcal,
    });
  }, [tdee, bmr, pWeight, pGoal, pHeight, pWeeks, stepsPct, steps, coachKcal, sex]);
  const plan = loss && 'plan' in loss ? loss.plan : null;
  const blocked = loss && 'blocked' in loss ? loss.blocked : null;

  const goal = weightGoal(pWeight, pGoal);

  // Mantener o ganar: comer a mantenimiento o con un superávit moderado (el músculo no se gana
  // más rápido comiendo más; el exceso se va a grasa).
  const altPlan = useMemo(() => {
    if (!tdee || !pWeight || !pGoal || !pWeeks || pWeeks < 1) return null;
    if (goal === 'maintain') return { dailyIntake: tdee, surplus: 0, weeklyRate: 0, warnings: [] };
    if (goal !== 'gain') return null;
    const totalKg = pGoal - pWeight;
    const asked = (totalKg * KCAL_PER_KG_FAT) / (pWeeks * 7);
    const surplus = Math.min(asked, MOST_SURPLUS);
    // What those calories give, which is not what was asked for when the deadline is too short.
    const weeklyRate = (surplus * 7) / KCAL_PER_KG_FAT;
    const warnings: { level: 'warning' | 'danger'; msg: string }[] = [];
    const ratePct = (weeklyRate / pWeight) * 100;
    if (asked > MOST_SURPLUS) {
      warnings.push({
        level: 'warning',
        msg: `Con más de ${MOST_SURPLUS} kcal de más ganarías sobre todo grasa. A este ritmo tardarás unas ${Math.ceil(totalKg / weeklyRate)} semanas.`,
      });
    } else if (ratePct > 0.5) {
      warnings.push({
        level: 'warning',
        msg: `Subir un ${formatNumber(ratePct, 1)} % semanal es rápido: parte será grasa. Para ganar músculo limpio, alarga el plazo.`,
      });
    }
    return { dailyIntake: tdee + surplus, surplus, weeklyRate, warnings };
  }, [tdee, pWeight, pGoal, pWeeks, goal]);

  const takeSteps = (next: number, pct: number) => {
    setPickedSteps(next);
    onStepsChange?.(next);
    setStepsPct(pct);
    persistWeightPlan({ stepsPct: pct });
  };

  const takeStepsPct = (pct: number) => {
    if (!plan || !pWeight) return;
    const walked = calcStepsFromKcal(pWeight, (plan.dailyDeficitNeeded * pct) / 100);
    takeSteps(Math.min(Math.round(walked), MOST_STEPS), pct);
  };

  const handleManualSteps = (val: number) => {
    if (!plan || !pWeight || val < 0) return;
    const next = Math.min(val, MOST_STEPS);
    const manualStepsKcal = calcStepsKcal(pWeight, next);
    const newStepsPct = Math.min(
      100,
      Math.max(0, (manualStepsKcal / plan.dailyDeficitNeeded) * 100),
    );
    takeSteps(next, newStepsPct);
  };

  const takeWeeks = (next: string) => {
    setWeeks(next);
    const value = parseNumber(next);
    if (!onGoalChange) persistWeightPlan({ weeks: next });
    else if (value && value >= 1 && pWeight && pGoal)
      onGoalChange({
        weeklyGoal: paceOf(Math.abs(pWeight - pGoal) / value),
      });
  };

  const notice = ({ level, msg, weeks: better }: PlanNotice) => (
    <div className="plan-notice">
      <p role="alert" className="plan-warning" data-level={level}>
        {msg}
      </p>
      {better && (
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => takeWeeks(String(better))}
        >
          Usar {better} semanas
        </button>
      )}
    </div>
  );

  const coached = coachKcal && (
    <>
      {ownSteps && (
        <div className="plan-steps">
          <span>Pasos diarios</span>
          <input
            className="form-input"
            inputMode="numeric"
            aria-label="Pasos diarios"
            value={ownSteps.value ? formatNumber(ownSteps.value) : ''}
            onChange={(e) =>
              ownSteps.onChange(Math.min(MOST_STEPS, Number(e.target.value.replace(/\D/g, ''))))
            }
          />
        </div>
      )}
      <CoachKcal {...coachKcal} />
    </>
  );

  if (!tdee) {
    return (
      <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
        Faltan datos básicos para calcular tu gasto diario.
      </p>
    );
  }

  return (
    <div>
      <div className="plan-pair">
        <div className="form-group">
          <label className="form-label" htmlFor="plan-goal">
            Peso objetivo (kg)
          </label>
          <input
            id="plan-goal"
            type="text"
            inputMode="decimal"
            className="form-input"
            value={showDecimal(goalWeight)}
            onChange={(e) => {
              const next = readDecimal(e.target.value);
              if (next === null) return;
              if (onGoalChange) {
                setWeeks(null);
                onGoalChange({ goalWeight: next });
              } else setTypedGoal(next);
            }}
          />
        </div>
        {/* Keeping the weight has no deadline: the field only shows when there is a change to time. */}
        {goal !== 'maintain' && (
          <div className="form-group">
            <label className="form-label" htmlFor="plan-weeks">
              Plazo (semanas)
            </label>
            <input
              id="plan-weeks"
              type="number"
              className="form-input"
              value={weeks}
              onChange={(e) => {
                takeWeeks(e.target.value);
              }}
              min={1}
              max={104}
            />
          </div>
        )}
      </div>

      {/* Without a goal or a deadline the section was two empty boxes and nothing else. */}
      {blocked && notice(blocked)}
      {!loss && !altPlan && (
        <p
          className="text-sm"
          role={outOfRange ? 'alert' : undefined}
          style={{ color: outOfRange ? 'var(--color-danger)' : 'var(--text-secondary)' }}
        >
          {outOfRange
            ? WEIGHT_RANGE
            : pGoal
              ? 'Revisa el plazo y tus datos personales (edad, altura y actividad) para calcularlo.'
              : 'Escribe tu peso objetivo y el plazo para ver cuántas calorías tomar al día.'}
        </p>
      )}

      {altPlan && (
        <div>
          {coached || (
            <div className="plan-result">
              <div className="plan-result-value">{formatNumber(altPlan.dailyIntake)} kcal</div>
              <div className="plan-label">
                {goal === 'maintain' ? 'Calorías de mantenimiento' : 'Calorías diarias para ganar'}
              </div>
              <div className="plan-note">
                {goal === 'maintain'
                  ? `Tu gasto diario estimado: ${formatNumber(tdee)} kcal`
                  : `Gasto diario ${formatNumber(tdee)} + superávit ${formatNumber(altPlan.surplus)} kcal · ${formatNumber(altPlan.weeklyRate, 2)} kg/semana`}
              </div>
            </div>
          )}
          {(coachKcal ? [] : altPlan.warnings).map((w, i) => (
            <div key={i} role="alert" className="plan-warning" data-level={w.level}>
              {w.msg}
            </div>
          ))}
          {onSave && (
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%', marginTop: '1rem' }}
              onClick={() =>
                onSave(
                  Math.round(altPlan.dailyIntake),
                  goalWeight,
                  altPlan.weeklyRate && paceOf(altPlan.weeklyRate),
                  0,
                )
              }
            >
              {saveButtonText}
            </button>
          )}
        </div>
      )}

      {plan && (
        <div>
          {/* Summary KPIs */}
          <div className="plan-pair">
            <div className="plan-figure">
              <div className="plan-figure-value">{formatNumber(plan.totalKgToLose, 1)} kg</div>
              <div className="plan-label">Total a perder</div>
            </div>
            <div className="plan-figure">
              {coachKcal ? (
                <>
                  <div className="plan-figure-value">{formatNumber(plan.weeklyRate, 2)} kg</div>
                  <div className="plan-label">Por semana</div>
                </>
              ) : (
                <>
                  <div className="plan-figure-value">{formatNumber(plan.dailyDeficitNeeded)}</div>
                  <div className="plan-label">Déficit diario (kcal)</div>
                </>
              )}
            </div>
          </div>

          {/* With a coach's plan there is no split to choose: they set what is eaten. */}
          {!coachKcal && (
            <div className="plan-split">
              <div className="plan-split-title">Reparto del déficit: arrastra para ajustar</div>

              <div
                className="plan-range-track"
                style={{ '--plan-steps': `${plan.stepsPct}%` } as CSSProperties}
              >
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={plan.stepsPct}
                  onChange={(e) => {
                    takeStepsPct(Number(e.target.value));
                  }}
                  className="plan-range"
                  aria-label="Reparto del déficit entre pasos y dieta"
                />
              </div>

              {/* Labels under slider */}
              <div className="plan-split-row">
                <span className="plan-split-kcal">
                  <Footprints size={13} /> {formatNumber(plan.stepsKcal)} kcal
                </span>
                <span>
                  {Math.round(plan.stepsPct)} % pasos / {Math.round(100 - plan.stepsPct)} % dieta
                </span>
                <span className="plan-split-kcal">
                  <Utensils size={13} /> {formatNumber(plan.dietDeficit)} kcal
                </span>
              </div>

              {/* Steps needed */}
              <div className="plan-steps">
                <span>Pasos diarios (estimado)</span>
                <input
                  className="form-input"
                  inputMode="numeric"
                  aria-label="Pasos diarios"
                  value={typedSteps ?? formatNumber(plan.stepsNeeded)}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '');
                    setTypedSteps(digits && formatNumber(Number(digits)));
                    if (digits) handleManualSteps(Number(digits));
                  }}
                  onBlur={() => setTypedSteps(null)}
                />
              </div>
            </div>
          )}

          {/* Result: what to eat */}
          {coached || (
            <div className="plan-result">
              <div className="plan-result-value">{formatNumber(plan.dailyIntake)} kcal</div>
              <div className="plan-label">Calorías diarias a comer</div>
              <div className="plan-note">
                Gasto diario {formatNumber(tdee)} − recorte {formatNumber(plan.dietDeficit)} kcal
              </div>
            </div>
          )}

          {plan.warnings[0] && notice(plan.warnings[0])}

          {onSave && (
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%', marginTop: '1rem' }}
              onClick={() =>
                onSave(
                  Math.round(plan.dailyIntake),
                  goalWeight,
                  paceOf(plan.weeklyRate),
                  plan.stepsNeeded < LEAST_STEP_GOAL ? 0 : plan.stepsNeeded,
                )
              }
            >
              {saveButtonText}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
