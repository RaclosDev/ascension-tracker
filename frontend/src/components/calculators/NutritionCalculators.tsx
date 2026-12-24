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
import { Select } from '@/components/ui/select';

const ACTIVITY = [
  { value: '1.2', label: 'Sedentario' },
  { value: '1.375', label: 'Ligero' },
  { value: '1.55', label: 'Moderado' },
  { value: '1.725', label: 'Alto' },
  { value: '1.9', label: 'Muy alto' },
];

/** `own`: starts from the figures of whoever is signed in. `coach`: works out someone else's, and types them. */
export default function NutritionCalculators({ own, coach }: { own: boolean; coach: boolean }) {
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

  const field = (
    id: string,
    label: string,
    value: string,
    onChange: (value: string) => void,
    placeholder: string,
  ) => (
    <div className="form-group">
      <label className="form-label" htmlFor={id}>
        {label}
      </label>
      <DecimalTextInput
        id={id}
        className="form-input"
        value={value}
        onChange={onChange}
        placeholder={placeholder}
      />
    </div>
  );
  const sexField = (id: string) => (
    <div className="form-group">
      <label className="form-label" htmlFor={id}>
        Sexo
      </label>
      <Select
        id={id}
        className="form-input"
        value={sex}
        onChange={(e) => setSex(e.target.value as 'M' | 'F')}
      >
        <option value="M">Hombre</option>
        <option value="F">Mujer</option>
      </Select>
    </div>
  );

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
              En reposo {coach ? 'gasta' : 'gastas'} {kcal(bmr)} kcal (metabolismo basal).
            </span>
          </div>
        ) : (
          <p className="calc-intro">
            {coach
              ? 'Edad, altura y peso del atleta.'
              : 'Rellena sexo, edad, altura, peso y nivel de actividad en Ajustes.'}
          </p>
        )}
        {coach && (
          <div className="calc-fields">
            {sexField('calc-tdee-sex')}
            {field('calc-tdee-age', 'Edad', age, setAge, '30')}
            {field('calc-tdee-height', 'Altura (cm)', heightCm, setHeightCm, '173')}
            {field('calc-tdee-weight', 'Peso (kg)', weightKg, setWeightKg, '80,5')}
            <div className="form-group calc-field-wide">
              <label className="form-label" htmlFor="calc-tdee-activity">
                Actividad
              </label>
              <Select
                id="calc-tdee-activity"
                className="form-input"
                value={activityFactor}
                onChange={(e) => setActivityFactor(e.target.value)}
              >
                {ACTIVITY.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
          </div>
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
              : coach
                ? 'Altura y medidas del atleta.'
                : sex === 'F'
                  ? 'Mide cintura, cuello y cadera para ver la estimación.'
                  : 'Mide cintura y cuello para ver la estimación.'}
          </p>
        )}
        <div className="calc-fields">
          {coach && (
            <>
              {sexField('calc-bf-sex')}
              {field('calc-bf-height', 'Altura (cm)', heightCm, setHeightCm, '173')}
            </>
          )}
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
