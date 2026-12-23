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

  /** Con una pauta en vigor las calorías son las del entrenador, no las de esta cuenta. */
  coachKcal?: { training: number; rest: number } | null;

  /** Las calorías y la meta con la que se han calculado. */
  onSave?: (totalKcal: number, goalWeight: string) => void;
  saveButtonText?: string;
}

/** Nobody is told to eat less than this, whatever the deadline asks for. */
const LEAST_KCAL = { F: 1200, M: 1500 };
/** Above this what is gained is mostly fat. */
const MOST_SURPLUS = 500;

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
  coachKcal,
  onSave,
  saveButtonText = 'Guardar y continuar',
}: WeightLossPlanProps) {
  const [savedPlan] = useState(readWeightPlan);

  const [typedGoal, setTypedGoal] = useState<string | null>(null);
  const goalWeight = onGoalChange ? initialGoalWeight : (typedGoal ?? initialGoalWeight);
  const [typedWeeks, setWeeks] = useState<string | null>(null);
  const [stepsPct, setStepsPct] = useState<number>(savedPlan.stepsPct ?? 50); // % of deficit from steps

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

  const plan = useMemo(() => {
    if (!tdee || !bmr || !pWeight || !pGoal || !pWeeks || pWeeks < 1) return null;
    if (pGoal > pWeight - MAINTAIN_MARGIN_KG) return null;

    const totalKgToLose = pWeight - pGoal;
    const totalKcalToLose = totalKgToLose * KCAL_PER_KG_FAT;
    const totalDays = pWeeks * 7;
    const dailyDeficitNeeded = totalKcalToLose / totalDays;
    const weeklyRate = totalKgToLose / pWeeks;

    const stepsKcal = dailyDeficitNeeded * (stepsPct / 100);
    const dietDeficit = dailyDeficitNeeded - stepsKcal;
    const dailyIntake = tdee - dietDeficit;

    const stepsNeeded = Math.round(calcStepsFromKcal(pWeight, stepsKcal));

    const warnings: { level: 'warning' | 'danger'; msg: string }[] = [];

    const least = LEAST_KCAL[sex];
    const tooLittle = !coachKcal && Math.round(dailyIntake) < least;
    if (tooLittle) {
      const spare = tdee - least;
      const needed = Math.ceil((totalKcalToLose * (1 - stepsPct / 100)) / (spare * 7));
      const way =
        spare > 0 && needed <= 104
          ? `Alarga el plazo a ${needed} semanas o camina más.`
          : 'Pon una meta más cercana o camina más.';
      warnings.push({
        level: 'danger',
        msg: `Tendrías que comer menos de ${formatNumber(least)} kcal al día. ${way}`,
      });
    }

    const ratePct = (weeklyRate / pWeight) * 100;
    if (ratePct > 1.5) {
      warnings.push({
        level: 'danger',
        msg: `Pierdes un ${formatNumber(ratePct, 1)} % por semana: te costará músculo. Alarga el plazo.`,
      });
    } else if (ratePct > 1) {
      warnings.push({
        level: 'warning',
        msg: `Pierdes un ${formatNumber(ratePct, 1)} % por semana: rápido. Come suficiente proteína.`,
      });
    }

    // What is eaten is the coach's figure: these two are about this sum's own.
    if (!tooLittle && !coachKcal && dailyIntake < bmr) {
      warnings.unshift({
        level: 'danger',
        msg: `Es menos de lo que gastas en reposo (${formatNumber(bmr)} kcal). Alarga el plazo.`,
      });
    }

    if (!coachKcal && stepsNeeded > 25000) {
      warnings.push({
        level: 'warning',
        msg: 'Son muchos pasos al día. Alarga el plazo.',
      });
    }

    if (!coachKcal && stepsPct >= 100) {
      warnings.push({
        level: 'warning',
        msg: 'Con esos pasos puedes comer a mantenimiento.',
      });
    }

    return {
      totalKgToLose,
      dailyDeficitNeeded,
      weeklyRate,
      stepsKcal,
      stepsNeeded,
      dietDeficit,
      dailyIntake,
      tooLittle,
      warnings,
    };
  }, [tdee, bmr, pWeight, pGoal, pWeeks, stepsPct, coachKcal, sex]);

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

  const handleManualSteps = (val: number) => {
    if (!plan || !pWeight || val < 0) return;
    const manualStepsKcal = calcStepsKcal(pWeight, val);
    const newStepsPct = Math.min(
      100,
      Math.max(0, (manualStepsKcal / plan.dailyDeficitNeeded) * 100),
    );
    setStepsPct(newStepsPct);
  };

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
                setWeeks(e.target.value);
                const value = parseNumber(e.target.value);
                if (!onGoalChange) persistWeightPlan({ weeks: e.target.value });
                else if (value && value >= 1 && pWeight && pGoal)
                  onGoalChange({
                    weeklyGoal: Math.round((Math.abs(pWeight - pGoal) / value) * 100) / 100,
                  });
              }}
              min={1}
              max={104}
            />
          </div>
        )}
      </div>

      {/* Without a goal or a deadline the section was two empty boxes and nothing else. */}
      {!plan && !altPlan && (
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
          {coachKcal ? (
            <CoachKcal {...coachKcal} />
          ) : (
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
          {altPlan.warnings.map((w, i) => (
            <div key={i} role="alert" className="plan-warning" data-level={w.level}>
              {w.msg}
            </div>
          ))}
          {onSave && (
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%', marginTop: '1rem' }}
              onClick={() => onSave(Math.round(altPlan.dailyIntake), goalWeight)}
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
                style={{ '--plan-steps': `${stepsPct}%` } as CSSProperties}
              >
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={stepsPct}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setStepsPct(v);
                    persistWeightPlan({ stepsPct: v });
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
                  {Math.round(stepsPct)} % pasos / {Math.round(100 - stepsPct)} % dieta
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
                  value={formatNumber(plan.stepsNeeded)}
                  onChange={(e) => handleManualSteps(Number(e.target.value.replace(/\D/g, '')))}
                />
              </div>
            </div>
          )}

          {/* Result: what to eat */}
          {coachKcal ? (
            <CoachKcal {...coachKcal} />
          ) : (
            !plan.tooLittle && (
              <div className="plan-result">
                <div className="plan-result-value">{formatNumber(plan.dailyIntake)} kcal</div>
                <div className="plan-label">Calorías diarias a comer</div>
                <div className="plan-note">
                  Gasto diario {formatNumber(tdee)} − recorte {formatNumber(plan.dietDeficit)} kcal
                </div>
              </div>
            )
          )}

          {/* The most serious one: three at once were a wall nobody read. */}
          {[...plan.warnings]
            .sort((a, b) => Number(b.level === 'danger') - Number(a.level === 'danger'))
            .slice(0, 1)
            .map((w, i) => (
              <div key={i} role="alert" className="plan-warning" data-level={w.level}>
                {w.msg}
              </div>
            ))}

          {onSave && !plan.tooLittle && (
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%', marginTop: '1rem' }}
              onClick={() => onSave(Math.round(plan.dailyIntake), goalWeight)}
            >
              {saveButtonText}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
