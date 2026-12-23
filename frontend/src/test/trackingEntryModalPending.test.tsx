import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { TrackingEntryModal } from '../components/tracking/TrackingEntryModal';
import type { TrackingModalData } from '../types/tracking';

const modalData = {
  fullLabel: 'lunes 1 de noviembre',
  dayData: { weight: 80, steps: 100, calories: null },
} as unknown as TrackingModalData;

function mount(onClose: () => void) {
  render(
    <TrackingEntryModal
      modalData={modalData}
      modalWeight="80"
      modalSteps="100"
      weightDeltas={[]}
      stepsDeltas={[]}
      onWeightChange={vi.fn()}
      onStepsChange={vi.fn()}
      onDeltaAdjust={vi.fn()}
      onSave={vi.fn()}
      onDelete={vi.fn()}
      onClose={onClose}
    />,
  );
}

it('closes with its button', () => {
  const onClose = vi.fn();
  mount(onClose);
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('with no weight to start from, the steps wait and the field is ready to type', () => {
  const props = {
    modalData: { ...modalData, dayData: { weight: null, steps: null, calories: null } },
    modalSteps: '',
    weightDeltas: [-0.1, 0.1],
    stepsDeltas: [100],
    onWeightChange: vi.fn(),
    onStepsChange: vi.fn(),
    onDeltaAdjust: vi.fn(),
    onSave: vi.fn(),
    onDelete: vi.fn(),
    onClose: vi.fn(),
    hasWeight: false,
  };
  const { rerender } = render(<TrackingEntryModal {...props} modalWeight="" />);
  expect(screen.getByLabelText('Peso')).toHaveFocus();
  expect(screen.getByRole('button', { name: 'Ajustar peso en +0,10 kg' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Ajustar pasos en +100' })).toBeEnabled();

  rerender(<TrackingEntryModal {...props} modalWeight="80" />);
  expect(screen.getByRole('button', { name: 'Ajustar peso en +0,10 kg' })).toBeEnabled();
});
