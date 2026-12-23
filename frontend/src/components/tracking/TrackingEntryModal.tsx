import { BackCloses } from '@/hooks/use-back-closes';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import React, { useRef, useState } from 'react';
import { Trash2, Apple, X } from 'lucide-react';
import { TrackingModalData } from '../../types/tracking';
import { MetricStepper } from './MetricStepper';
import { formatNumber } from '../../utils/formatNumber';
import { capitalizeFirst } from '../../utils/dateHelper';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import '../../styles/tracking-entry.css';

interface TrackingEntryModalProps {
  pending?: boolean;
  modalData: TrackingModalData | null;
  modalWeight: string;
  modalSteps: string;
  /** Asked about a weight far from the last one; saving again keeps it. */
  doubt?: string | null;
  weightDeltas: number[];
  stepsDeltas: number[];
  onWeightChange: (val: string) => void;
  onStepsChange: (val: string) => void;
  onDeltaAdjust: (metric: 'weight' | 'steps', delta: number) => void;
  /** Whether there is a weight to start from: without one the steps have nothing to add to. */
  hasWeight?: boolean;
  onSave: () => void;
  onDelete: () => void;
  onClose: () => void;
  /** Daily steps a coach asked for, shown under the steps field. */
  stepGoal?: { steps: number; coach: string } | null;
}

export const TrackingEntryModal: React.FC<TrackingEntryModalProps> = ({
  pending = false,
  modalData,
  modalWeight,
  modalSteps,
  doubt,
  weightDeltas,
  stepsDeltas,
  onWeightChange,
  onStepsChange,
  onDeltaAdjust,
  hasWeight = true,
  onSave,
  onDelete,
  onClose,
  stepGoal,
}) => {
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const previousFocus = useRef<HTMLElement | null>(null);
  const weightInput = useRef<HTMLInputElement>(null);

  if (!modalData) return null;

  const canStepWeight = hasWeight || modalWeight.trim() !== '';
  const hasDataToDelete = modalData.dayData.weight !== null || modalData.dayData.steps !== null;

  return (
    <DialogPrimitive.Root
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="modal-backdrop">
          <DialogPrimitive.Content
            className="modal-content te"
            aria-describedby={undefined}
            onOpenAutoFocus={(event) => {
              previousFocus.current =
                document.activeElement instanceof HTMLElement ? document.activeElement : null;
              if (canStepWeight) return;
              event.preventDefault();
              weightInput.current?.focus();
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              previousFocus.current?.focus();
            }}
            onEscapeKeyDown={(event) => {
              if (pending) event.preventDefault();
            }}
            onPointerDownOutside={(event) => {
              if (pending) event.preventDefault();
            }}
          >
            <BackCloses />
            <header className="te-head">
              <div>
                <p className="te-eyebrow">Registro del día</p>
                <DialogPrimitive.Title id="tracking-modal-title" className="te-title">
                  {capitalizeFirst(modalData.fullLabel)}
                </DialogPrimitive.Title>
              </div>
              <button
                type="button"
                className="close-btn"
                onClick={onClose}
                disabled={pending}
                aria-label="Cerrar modal de edición"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </header>

            <MetricStepper
              id="modal-weight-input"
              metric="weight"
              inputRef={weightInput}
              canStep={canStepWeight}
              value={modalWeight}
              onChange={onWeightChange}
              deltas={weightDeltas}
              onDelta={(step) => onDeltaAdjust('weight', step)}
            />
            {doubt && (
              <p role="alert" className="te-doubt">
                {doubt}
              </p>
            )}
            <MetricStepper
              id="modal-steps-input"
              metric="steps"
              value={modalSteps}
              onChange={onStepsChange}
              deltas={stepsDeltas}
              onDelta={(step) => onDeltaAdjust('steps', step)}
            />
            <CoachStepGoal goal={stepGoal} />

            <p className="te-kcal">
              <Apple size={16} aria-hidden="true" />
              <span>Calorías del día</span>
              <strong>
                {modalData.dayData.calories !== null
                  ? `${formatNumber(modalData.dayData.calories)} kcal`
                  : 'Sin comidas'}
              </strong>
            </p>

            <footer className="te-foot">
              {hasDataToDelete && (
                <button
                  type="button"
                  className="te-delete"
                  onClick={() => setConfirmDeleteOpen(true)}
                  disabled={pending}
                >
                  <Trash2 size={16} aria-hidden="true" /> Borrar día
                </button>
              )}
              <button
                type="button"
                className="btn btn-secondary te-cancel"
                onClick={onClose}
                disabled={pending}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-primary te-save"
                disabled={pending}
                onClick={onSave}
              >
                {doubt ? 'Guardar igual' : 'Guardar'}
              </button>
            </footer>
          </DialogPrimitive.Content>
        </DialogPrimitive.Overlay>
      </DialogPrimitive.Portal>

      <AlertDialog open={confirmDeleteOpen} onOpenChange={setConfirmDeleteOpen}>
        <AlertDialogContent
          className="card"
          style={{
            maxWidth: '380px',
            background: 'var(--bg-card)',
            border: '1px solid var(--border-medium)',
            borderRadius: '16px',
            padding: '1.25rem',
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle
              style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-primary)' }}
            >
              ¿Borrar el día?
            </AlertDialogTitle>
            <AlertDialogDescription style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Se borran el peso y los pasos del {modalData?.fullLabel}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter
            style={{
              marginTop: '1rem',
              display: 'flex',
              gap: '0.5rem',
              justifyContent: 'flex-end',
            }}
          >
            <AlertDialogCancel className="btn btn-secondary">Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              className="btn btn-danger btn-press"
              onClick={() => {
                setConfirmDeleteOpen(false);
                onDelete();
              }}
            >
              Borrar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DialogPrimitive.Root>
  );
};

/** The daily steps a coach asked for, under the steps the athlete is logging. */
function CoachStepGoal({ goal }: { goal?: { steps: number; coach: string } | null }) {
  if (!goal) return null;
  return (
    <p className="te-goal">
      Objetivo de {goal.coach}: <strong>{formatNumber(goal.steps)} pasos al día</strong>
    </p>
  );
}
