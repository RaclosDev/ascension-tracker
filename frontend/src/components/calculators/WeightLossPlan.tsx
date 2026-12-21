import { formatNumber } from '../../utils/formatNumber';
import { readWeightPlan, persistWeightPlan } from '../../utils/weightPlanPreferences';
import { readDecimal, showDecimal } from '../../utils/decimalText';
import { useState, useMemo } from 'react';
import { Footprints, Utensils } from 'lucide-react';
import {
  KCAL_PER_KG_FAT,
  parseNumber,
  calcBmr,
  calcTdee,
  calcStepsFromKcal,
  calcStepsKcal,
} from '../../utils/nutritionCalculators';
import { NumberInput } from '@/components/ui/number-input';

/** Within this margin of the current weight the goal is to keep it, not to lose or gain. */
const MAINTAIN_MARGIN_KG = 0.5;

export type WeightGoal = 'lose' | 'maintain' | 'gain';

export function weightGoal(current: number | null, goal: number | null): WeightGoal | null {
  if (!current || !goal) return null;
  if (Math.abs(goal - current) < MAINTAIN_MARGIN_KG) return 'maintain';
  return goal < current ? 'lose' : 'gain';
}

interface WeightLossPlanProps {
  initialWeightKg: string;
  initialGoalWeight: string;
  age: string;
  heightCm: string;
  sex: 'M' | 'F';
  activityFactor: string;

  /** Las calorías y la meta con la que se han calculado. */
  onSave?: (totalKcal: number, goalWeight: string) => void;
  saveButtonText?: string;
}

export default function WeightLossPlan({
  initialWeightKg,
  initialGoalWeight,
  age,
  heightCm,
  sex,
  activityFactor,
  onSave,
  saveButtonText = 'Guardar y continuar',
}: WeightLossPlanProps) {
  const [savedPlan] = useState(readWeightPlan);

  // La meta es la de Datos personales mientras no se escriba otra aquí; no se guarda aparte.
  const [typedGoal, setTypedGoal] = useState<string | null>(null);
  const goalWeight = typedGoal ?? initialGoalWeight;
  const [weeks, setWeeks] = useState<string>(savedPlan.weeks ?? '16');
  const [stepsPct, setStepsPct] = useState<number>(savedPlan.stepsPct ?? 50); // % of deficit from steps

  const pAge = parseNumber(age);
  const pHeight = parseNumber(heightCm);
  const pWeight = parseNumber(initialWeightKg);
  const pAct = parseNumber(activityFactor) || 1.2;

  const bmr = pWeight && pHeight && pAge ? calcBmr(sex, pWeight, pHeight, pAge) : null;
  const tdee = bmr ? calcTdee(bmr, pAct) : null;

  const pGoal = parseNumber(goalWeight);
  const pWeeks = parseNumber(weeks);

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

    const ratePct = (weeklyRate / pWeight) * 100;
    if (ratePct > 1.5) {
      warnings.push({
        level: 'danger',
        msg: `Ritmo del ${formatNumber(ratePct, 1)}% semanal: riesgo de pérdida muscular. Aumenta el plazo.`,
      });
    } else if (ratePct > 1) {
      warnings.push({
        level: 'warning',
        msg: `Ritmo del ${formatNumber(ratePct, 1)}% semanal: agresivo pero viable si mantienes proteína alta.`,
      });
    }

    if (dailyIntake < bmr) {
      warnings.push({
        level: 'danger',
        msg: `Ingesta de ${formatNumber(dailyIntake)} kcal por debajo de tu BMR (${formatNumber(bmr)} kcal). Mueve el slider hacia pasos o aumenta el plazo.`,
      });
    }

    if (stepsNeeded > 25000) {
      warnings.push({
        level: 'warning',
        msg: `${formatNumber(stepsNeeded)} pasos diarios es muy ambicioso. Reduce el % de pasos o aumenta el plazo.`,
      });
    }

    if (stepsPct >= 100) {
      warnings.push({
        level: 'warning',
        msg: `¡Solo con los pasos cubres el déficit! Puedes comer a mantenimiento (${formatNumber(tdee)} kcal).`,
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
      warnings,
    };
  }, [tdee, bmr, pWeight, pGoal, pWeeks, stepsPct]);

  const goal = weightGoal(pWeight, pGoal);

  // Mantener o ganar: comer a mantenimiento o con un superávit moderado (el músculo no se gana
  // más rápido comiendo más; el exceso se va a grasa).
  const altPlan = useMemo(() => {
    if (!tdee || !pWeight || !pGoal || !pWeeks || pWeeks < 1) return null;
    if (goal === 'maintain') return { dailyIntake: tdee, surplus: 0, weeklyRate: 0, warnings: [] };
    if (goal !== 'gain') return null;
    const totalKg = pGoal - pWeight;
    const weeklyRate = totalKg / pWeeks;
    const surplus = Math.min((totalKg * KCAL_PER_KG_FAT) / (pWeeks * 7), 500);
    const warnings: { level: 'warning' | 'danger'; msg: string }[] = [];
    const ratePct = (weeklyRate / pWeight) * 100;
    if (ratePct > 0.5) {
      warnings.push({
        level: 'warning',
        msg: `Subir un ${formatNumber(ratePct, 1)}% semanal es rápido: parte será grasa. Para ganar músculo limpio, alarga el plazo.`,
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

  const sliderBg = `linear-gradient(to right, var(--color-carbs) 0%, var(--color-carbs) ${stepsPct}%, var(--color-fat) ${stepsPct}%, var(--color-fat) 100%)`;

  return (
    <div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '0.75rem',
          marginBottom: '1rem',
        }}
      >
        <div className="form-group" style={{ marginBottom: 0 }}>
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
              if (next !== null) setTypedGoal(next);
            }}
          />
        </div>
        {/* Keeping the weight has no deadline: the field only shows when there is a change to time. */}
        {goal !== 'maintain' && (
          <div className="form-group" style={{ marginBottom: 0 }}>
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
                persistWeightPlan({ weeks: e.target.value });
              }}
              min={1}
              max={104}
            />
          </div>
        )}
      </div>

      {/* Without a goal or a deadline the section was two empty boxes and nothing else. */}
      {!plan && !altPlan && (
        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          {pGoal
            ? 'Revisa el plazo y tus datos personales (edad, altura y actividad) para calcularlo.'
            : 'Escribe tu peso objetivo y el plazo para ver cuántas calorías tomar al día.'}
        </p>
      )}

      {altPlan && (
        <div>
          <div
            className="kpi-card"
            style={{
              textAlign: 'center',
              padding: '24px',
              marginBottom: '1rem',
              border: '1.5px solid var(--accent-primary)',
            }}
          >
            <div
              className="kpi-value"
              style={{ color: 'var(--accent-primary)', fontSize: '2.5rem' }}
            >
              {formatNumber(altPlan.dailyIntake)} kcal
            </div>
            <div className="kpi-detail">
              {goal === 'maintain' ? 'Calorías de mantenimiento' : 'Calorías diarias para ganar'}
            </div>
            <div style={{ marginTop: '6px', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              {goal === 'maintain'
                ? `Tu gasto diario estimado: ${formatNumber(tdee)} kcal`
                : `Gasto diario ${formatNumber(tdee)} + superávit ${formatNumber(altPlan.surplus)} kcal · ${formatNumber(altPlan.weeklyRate, 2)} kg/semana`}
            </div>
          </div>
          {altPlan.warnings.map((w, i) => (
            <div
              key={i}
              role="alert"
              className={`kpi-card ${w.level}`}
              style={{
                marginBottom: '8px',
                border: '1.5px solid var(--color-carbs)',
                padding: '12px 16px',
              }}
            >
              <span style={{ fontSize: '0.85rem' }}>{w.msg}</span>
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
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '0.75rem',
              marginBottom: '1rem',
            }}
          >
            <div className="kpi-card" style={{ padding: '16px', textAlign: 'center' }}>
              <div className="kpi-value" style={{ fontSize: '1.3rem' }}>
                {formatNumber(plan.totalKgToLose, 1)} kg
              </div>
              <div className="kpi-detail">Total a perder</div>
            </div>
            <div className="kpi-card" style={{ padding: '16px', textAlign: 'center' }}>
              <div className="kpi-value" style={{ fontSize: '1.3rem' }}>
                {formatNumber(plan.dailyDeficitNeeded)}
              </div>
              <div className="kpi-detail">Déficit diario (kcal)</div>
            </div>
          </div>

          {/* Interactive slider */}
          <div className="kpi-card" style={{ padding: '20px', marginBottom: '1rem' }}>
            <div
              style={{
                fontSize: '0.85rem',
                color: 'var(--text-secondary)',
                marginBottom: '8px',
                fontWeight: 600,
              }}
            >
              Reparto del déficit: arrastra para ajustar
            </div>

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
              style={{
                width: '100%',
                height: '28px',
                borderRadius: '8px',
                appearance: 'none',
                WebkitAppearance: 'none',
                background: sliderBg,
                outline: 'none',
                cursor: 'grab',
                border: 'none',
              }}
              aria-label="Reparto del déficit entre pasos y dieta"
            />

            {/* Labels under slider */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: '0.8rem',
                marginTop: '8px',
              }}
            >
              <span
                style={{
                  color: 'var(--color-carbs)',
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <Footprints size={13} /> {formatNumber(plan.stepsKcal)} kcal
              </span>
              <span style={{ color: 'var(--text-secondary)', fontSize: '0.75rem' }}>
                {Math.round(stepsPct)} % pasos / {Math.round(100 - stepsPct)} % dieta
              </span>
              <span
                style={{
                  color: 'var(--color-fat)',
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <Utensils size={13} /> {formatNumber(plan.dietDeficit)} kcal
              </span>
            </div>

            {/* Steps needed */}
            <div
              style={{
                marginTop: '12px',
                padding: '10px 14px',
                background: 'var(--bg-glass)',
                borderRadius: '8px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                Pasos diarios (estimado)
              </span>
              <NumberInput
                className="form-input"
                style={{
                  width: '100px',
                  textAlign: 'right',
                  fontWeight: 'bold',
                  color: 'var(--color-carbs)',
                }}
                value={plan.stepsNeeded}
                onValueChange={(n) => handleManualSteps(Math.round(n))}
              />
            </div>
          </div>

          {/* Result: what to eat */}
          <div
            className="kpi-card"
            style={{
              textAlign: 'center',
              padding: '24px',
              marginBottom: '1rem',
              border: '1.5px solid var(--accent-primary)',
            }}
          >
            <div
              className="kpi-value"
              style={{ color: 'var(--accent-primary)', fontSize: '2.5rem' }}
            >
              {formatNumber(plan.dailyIntake)} kcal
            </div>
            <div className="kpi-detail">Calorías diarias a comer</div>
            <div style={{ marginTop: '6px', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Gasto diario {formatNumber(tdee)} − recorte {formatNumber(plan.dietDeficit)} kcal
            </div>
          </div>

          {plan.warnings.map((w, i) => (
            <div
              key={i}
              role="alert"
              className={`kpi-card ${w.level}`}
              style={{
                marginBottom: '8px',
                border: `1.5px solid var(--color-${w.level === 'danger' ? 'fat' : 'carbs'})`,
                padding: '12px 16px',
              }}
            >
              <span style={{ fontSize: '0.85rem' }}>{w.msg}</span>
            </div>
          ))}

          {onSave && (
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
