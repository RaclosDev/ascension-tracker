import { formatNumber } from '../../utils/formatNumber';
import { useEffect, useState } from 'react';
import { DecimalTextInput } from '../ui/decimal-input';
import { useQuery } from '@tanstack/react-query';
import { Flame, Percent } from 'lucide-react';
import { settingsQuery, weightDashboardQuery } from '../../lib/queries';
import CalculatorCard from './CalculatorCard';
import {
  parseNumber,
  calcBmr,
  calcTdee,
  calcBodyFatNavy,
  calcBodyComposition,
} from '../../utils/nutritionCalculators';
import { InfoTip } from '@/components/ui/InfoTip';

/** `own`: starts from the figures of whoever is signed in; a coach works out someone else's. */
export default function NutritionCalculators({ own }: { own: boolean }) {
  const [sex, setSex] = useState<'M' | 'F'>('M');
  const [age, setAge] = useState<string>('');
  const [heightCm, setHeightCm] = useState<string>('');
  const [weightKg, setWeightKg] = useState<string>('');
  const [activityFactor, setActivityFactor] = useState<string>('1.2');

  // Body fat inputs
  const [waistCm, setWaistCm] = useState<string>('');
  const [neckCm, setNeckCm] = useState<string>('');
  const [hipCm, setHipCm] = useState<string>('');

  interface SettingsData {
    age?: number;
    heightCm?: number;
    sex?: 'M' | 'F';
    activityFactor?: number;
  }

  const dashboard = useQuery({ ...weightDashboardQuery, enabled: own });
  const settings = useQuery({ ...settingsQuery, enabled: own });
  const dashboardData = own ? dashboard.data : undefined;
  const settingsData = (own ? settings.data : undefined) as SettingsData | null | undefined;

  useEffect(() => {
    if (dashboardData?.currentWeight) {
      setWeightKg(String(dashboardData.currentWeight));
    }
    if (settingsData) {
      const s = settingsData;
      if (s.age) setAge(String(s.age));
      if (s.heightCm) setHeightCm(String(s.heightCm));
      if (s.sex) setSex(s.sex);
      if (s.activityFactor) setActivityFactor(String(s.activityFactor));
    }
  }, [dashboardData, settingsData]);

  const pAge = parseNumber(age);
  const pHeight = parseNumber(heightCm);
  const pWeight = parseNumber(weightKg);
  const pAct = parseNumber(activityFactor) || 1.2;
  const pWaist = parseNumber(waistCm);
  const pNeck = parseNumber(neckCm);
  const pHip = parseNumber(hipCm);

  const bmr = pWeight && pHeight && pAge ? calcBmr(sex, pWeight, pHeight, pAge) : null;
  const tdee = bmr ? calcTdee(bmr, pAct) : null;

  const bfPct = calcBodyFatNavy({
    sex,
    heightCm: pHeight || 0,
    waistCm: pWaist || 0,
    neckCm: pNeck || 0,
    hipCm: pHip || 0,
  });
  /** Every box filled in and still no figure. */
  const measured = !!(pWaist && pNeck && pHeight && (sex === 'M' || pHip));
  const bodyComp = bfPct && pWeight ? calcBodyComposition(pWeight, bfPct) : null;

  const kcal = (n: number) => formatNumber(Math.round(n));
  const one = (n: number) =>
    n.toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  return (
    <div className="util-cards">
      <CalculatorCard
        title="Calorías de mantenimiento"
        icon={<Flame size={18} />}
        defaultOpen={false}
      >
        {tdee && bmr ? (
          <div className="util-result">
            <span className="util-result-label">Gasto diario estimado</span>
            <span className="util-result-value tabular-nums">
              {kcal(tdee)} <small>kcal</small>
            </span>
            <span className="util-result-note tabular-nums">
              En reposo gastas {kcal(bmr)} kcal (metabolismo basal).
            </span>
          </div>
        ) : (
          <p className="calc-intro">
            Rellena sexo, edad, altura, peso y nivel de actividad en Ajustes.
          </p>
        )}
      </CalculatorCard>

      <CalculatorCard title="Grasa corporal" icon={<Percent size={18} />} defaultOpen={false}>
        {bfPct ? (
          <>
            <div className="util-result" role="status" aria-live="polite">
              <span className="util-result-label">
                Grasa corporal estimada{' '}
                <InfoTip label="Precisión de la estimación" align="start">
                  Margen de error de ±3-4 %. Un plicómetro o una DEXA afinan más.
                </InfoTip>
              </span>
              <span className="util-result-value tabular-nums">{one(bfPct)} %</span>
              {bodyComp && (
                <span className="util-result-note tabular-nums">
                  {one(bodyComp.fatKg)} kg de grasa · {one(bodyComp.leanKg)} kg de masa magra
                </span>
              )}
            </div>
          </>
        ) : (
          <p
            className="calc-intro"
            role={measured ? 'alert' : undefined}
            style={measured ? { color: 'var(--color-danger)' } : undefined}
          >
            {measured
              ? 'Esas medidas no cuadran. Revísalas.'
              : sex === 'F'
                ? 'Mide cintura, cuello y cadera para ver la estimación.'
                : 'Mide cintura y cuello para ver la estimación.'}
          </p>
        )}
        <div className="calc-fields">
          <div className="form-group">
            <label className="form-label" htmlFor="calc-bf-waist">
              Cintura (cm)
            </label>
            <DecimalTextInput
              id="calc-bf-waist"
              className="form-input"
              value={waistCm}
              onChange={setWaistCm}
              placeholder="En el ombligo"
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="calc-bf-neck">
              Cuello (cm)
            </label>
            <DecimalTextInput
              id="calc-bf-neck"
              className="form-input"
              value={neckCm}
              onChange={setNeckCm}
              placeholder="Bajo la nuez"
            />
          </div>
          {sex === 'F' && (
            <div className="form-group calc-field-wide">
              <label className="form-label" htmlFor="calc-bf-hip">
                Cadera (cm)
              </label>
              <DecimalTextInput
                id="calc-bf-hip"
                className="form-input"
                value={hipCm}
                onChange={setHipCm}
                placeholder="Parte más ancha"
              />
            </div>
          )}
        </div>
      </CalculatorCard>
    </div>
  );
}
