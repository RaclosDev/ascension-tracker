import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import WeightLossPlan from '@/components/calculators/WeightLossPlan';

const plan = (goal: string, onSave = vi.fn()) => {
  render(
    <WeightLossPlan
      initialWeightKg="60"
      initialGoalWeight={goal}
      age="30"
      heightCm="165"
      sex="F"
      activityFactor="1.2"
      onSave={onSave}
      saveButtonText="Aplicar"
    />,
  );
  return onSave;
};
const weeks = (value: string) =>
  fireEvent.change(screen.getByLabelText('Plazo (semanas)'), { target: { value } });

beforeEach(() => localStorage.clear());

it('un plazo imposible ni enseña ni deja aplicar unas calorías peligrosas', () => {
  const onSave = plan('45');
  weeks('2');
  expect(screen.queryByRole('button', { name: 'Aplicar' })).toBeNull();
  expect(screen.getByRole('alert').textContent).toContain('menos de 1.200 kcal');
  expect(document.body.textContent).not.toMatch(/-\d|−\d/);

  const needed = /plazo a (\d+) semanas/.exec(screen.getByRole('alert').textContent ?? '')?.[1];
  if (needed) {
    weeks(needed);
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect(onSave.mock.calls[0]?.[0]).toBeGreaterThanOrEqual(1200);
  }
  expect(needed).toBeTruthy();
});

it('al ganar peso, el ritmo que se dice es el que dan esas calorías', () => {
  plan('70');
  weeks('4');
  expect(document.body.textContent).toContain('0,45 kg/semana');
  expect(screen.getByRole('alert').textContent).toContain('22 semanas');
});
