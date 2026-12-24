import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import WeightLossPlan from '@/components/calculators/WeightLossPlan';
import { calcBmr } from '@/utils/nutritionCalculators';
import { leastHealthyKg, LEAST_KCAL, lossPlan, MOST_STEPS } from '@/utils/weightLossPlan';

const planFor = (weight: string, goal: string, onSave = vi.fn()) => (
  <WeightLossPlan
    initialWeightKg={weight}
    initialGoalWeight={goal}
    age="30"
    heightCm="165"
    sex="F"
    activityFactor="1.2"
    onSave={onSave}
    saveButtonText="Aplicar"
  />
);
const plan = (weight: string, goal: string) => {
  const onSave = vi.fn();
  render(planFor(weight, goal, onSave));
  return onSave;
};
const weeks = (value: string) =>
  fireEvent.change(screen.getByLabelText('Plazo (semanas)'), { target: { value } });
const text = () => document.body.textContent ?? '';

beforeEach(() => localStorage.clear());

it('un plazo imposible no enseña cifras: solo el plazo que sí vale, a un toque', () => {
  const onSave = plan('80', '55');
  weeks('3');
  expect(screen.queryByRole('button', { name: 'Aplicar' })).toBeNull();
  expect(text()).toContain('menos de 1.200 kcal o andar más de 20.000 pasos');
  expect(text()).not.toMatch(/Déficit|Pasos diarios|Calorías diarias/);
  fireEvent.click(screen.getByRole('button', { name: /^Usar \d+ semanas$/ }));
  // The deadline it gives needs nothing else: neither a warning about the pace nor another change.
  expect(text()).not.toMatch(/por semana:|Necesitas/);
  fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
  expect(onSave.mock.calls[0]?.[0]).toBeGreaterThanOrEqual(1200);
});

it('una meta por debajo de lo saludable para la altura no se puede aplicar', () => {
  plan('80', '35');
  weeks('60');
  expect(screen.getByRole('alert').textContent).toContain('Pon una meta de 50,4 kg o más');
  expect(screen.queryByRole('button', { name: 'Aplicar' })).toBeNull();
  expect(text()).not.toMatch(/Déficit|Pasos diarios/);
});

it('por encima del 1 % por semana avisa y propone el plazo que lo cumple', () => {
  const ask = { weightKg: 90, goalKg: 80, tdee: 3200, bmr: 1800, sex: 'M' as const };
  const made = (weeks: number) => {
    const result = lossPlan({ ...ask, weeks, heightCm: 180, stepsPct: 30, coached: false });
    return 'plan' in result ? result.plan.warnings[0] : result.blocked;
  };
  expect(made(9)).toMatchObject({ level: 'warning', weeks: 12 });
  expect(made(12)).toBeUndefined();
});

it('comer menos de lo que se gasta en reposo se arregla con el plazo que propone', () => {
  plan('90', '80');
  weeks('12');
  expect(screen.getByRole('alert').textContent).toContain('en reposo');
  fireEvent.click(screen.getByRole('button', { name: /^Usar \d+ semanas$/ }));
  expect(screen.queryByRole('alert')).toBeNull();
});

it('al ganar peso, el ritmo que se dice es el que dan esas calorías', () => {
  plan('60', '70');
  weeks('4');
  expect(text()).toContain('0,45 kg/semana');
  expect(screen.getByRole('alert').textContent).toContain('22 semanas');
});

describe('límites', () => {
  it('ninguna combinación pasa de los pasos ni baja de las calorías, y el plazo propuesto siempre vale', () => {
    for (const sex of ['F', 'M'] as const)
      for (const heightCm of [150, 170, 190])
        for (const weightKg of [48, 60, 80, 120, 180])
          for (const activity of [1.2, 1.55])
            for (const stepsPct of [0, 50, 100])
              for (const weeks of [1, 4, 16, 60, 104]) {
                const bmr = calcBmr(sex, weightKg, heightCm, 60)!;
                const tdee = bmr * activity;
                const goalKg = Math.max(leastHealthyKg(heightCm), weightKg * 0.8);
                if (goalKg > weightKg - 0.5) continue;
                const ask = {
                  weightKg,
                  goalKg,
                  tdee,
                  bmr,
                  sex,
                  heightCm,
                  stepsPct,
                  coached: false,
                };
                let made = lossPlan({ ...ask, weeks });
                if ('blocked' in made && made.blocked.weeks)
                  made = lossPlan({ ...ask, weeks: made.blocked.weeks });
                const label = JSON.stringify({ ...ask, weeks });
                expect('plan' in made || !made.blocked.weeks, label).toBe(true);
                if (!('plan' in made)) continue;
                expect(made.plan.stepsNeeded, label).toBeLessThanOrEqual(MOST_STEPS);
                expect(Math.round(made.plan.dailyIntake), label).toBeGreaterThanOrEqual(
                  Math.min(LEAST_KCAL[sex], Math.floor(tdee)),
                );
              }
  });
});

it('aplica los pasos con los que cuenta, y ninguno si son cuatro o el plan es otro', () => {
  const applied = (goal: string, steps?: string) => {
    const onSave = vi.fn();
    const { unmount } = render(planFor('80', goal, onSave));
    if (goal !== '80') weeks('60');
    if (steps)
      fireEvent.change(screen.getByLabelText('Pasos diarios'), { target: { value: steps } });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
    unmount();
    return onSave.mock.calls[0]?.[3] as number;
  };
  expect(applied('70', '3000')).toBe(3000);
  expect(applied('70', '600')).toBe(0);
  expect(applied('80')).toBe(0);
  expect(applied('85')).toBe(0);
});

it('los pasos diarios que se escriben siguen ahí al volver a abrir el plan', () => {
  const { unmount } = render(planFor('80', '70'));
  fireEvent.change(screen.getByLabelText('Pasos diarios'), { target: { value: '9.000' } });
  unmount();
  render(planFor('80', '70'));
  expect(screen.getByLabelText('Pasos diarios')).toHaveValue('9.000');
});

it('los pasos diarios se pueden borrar y escribir de nuevo sin saltarse ningún límite', () => {
  plan('80', '70');
  weeks('14');
  const steps = () => screen.getByLabelText<HTMLInputElement>('Pasos diarios');
  const type = (value: string) => fireEvent.change(steps(), { target: { value } });
  const shown = () => Number(steps().value.replace(/\D/g, ''));
  type('1');
  fireEvent.blur(steps());
  const least = shown();
  expect(least).toBeGreaterThan(1000);
  type('');
  expect(steps()).toHaveValue('');
  type('1');
  expect(steps()).toHaveValue('1');
  type('15000');
  fireEvent.blur(steps());
  expect(shown()).toBe(15_000);
  type('90000');
  fireEvent.blur(steps());
  expect(shown()).toBeLessThanOrEqual(MOST_STEPS);
  type('');
  fireEvent.blur(steps());
  expect(shown()).toBeGreaterThanOrEqual(least);
});

describe('con pasos guardados en la cuenta', () => {
  const steps = () => screen.getByLabelText('Pasos diarios');
  const saved = (onSave = vi.fn(), onStepsChange = vi.fn()) => ({
    onSave,
    onStepsChange,
    view: render(
      <WeightLossPlan
        initialWeightKg="80"
        initialGoalWeight="75"
        age="30"
        heightCm="165"
        sex="F"
        activityFactor="1.55"
        stepGoal={9000}
        onStepsChange={onStepsChange}
        onSave={onSave}
        saveButtonText="Aplicar"
      />,
    ),
  });

  it('el plan parte de ellos en cualquier dispositivo, y cambiar el plazo no los mueve', () => {
    localStorage.setItem('ascension_weight_loss_plan', JSON.stringify({ stepsPct: 20 }));
    const { onSave, onStepsChange } = saved();
    expect(steps()).toHaveValue('9.000');
    weeks('14');
    expect(steps()).toHaveValue('9.000');
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect(onSave.mock.calls[0]?.[3]).toBe(9000);
    expect(onStepsChange).not.toHaveBeenCalled();
  });

  it('un plazo con el que sobran pasos enseña los que quedan', () => {
    const { onSave } = saved();
    weeks('60');
    const shown = Number((steps() as HTMLInputElement).value.replace(/\D/g, ''));
    expect(shown).toBeLessThan(9000);
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect(onSave.mock.calls[0]?.[3]).toBe(shown);
  });

  it('mover el reparto los cambia', () => {
    const { onStepsChange } = saved();
    weeks('14');
    fireEvent.change(screen.getByRole('slider'), { target: { value: '20' } });
    expect(text()).toContain('20 % pasos / 80 % dieta');
    expect(onStepsChange).toHaveBeenCalledOnce();
  });
});
