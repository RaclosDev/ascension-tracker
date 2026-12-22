import { useState } from 'react';
import type { Program, ProgramExercise } from '@/lib/coach/coachPrograms';
import { adjustProgram, type DoseAdjustment } from '@/lib/coach/bulkPrescription';
import { PrescriptionSummary } from '../PrescriptionSummary';
import { Select } from '@/components/ui/select';
import { NumberInput } from '@/components/ui/number-input';

const INITIAL: DoseAdjustment = {
  day: null,
  exerciseId: null,
  kg: 0,
  percent: 0,
  reps: 0,
  rpe: 0,
  rir: 0,
};
/** What is prescribed, blank fields aside: `null` and a missing one are the same dose. */
const doseOf = (exercise: ProgramExercise) =>
  JSON.stringify(exercise, (_, value: unknown) => value ?? undefined);

export function BulkPrescription({
  program,
  onChange,
}: {
  program: Program;
  onChange: (program: Program) => void;
}) {
  const [delta, setDelta] = useState(INITIAL);
  const [preview, setPreview] = useState(false);
  const next = adjustProgram(program, delta);
  const changed = next.days.flatMap((day, di) =>
    day.exercises.flatMap((exercise, ei) =>
      doseOf(exercise) !== doseOf(program.days[di].exercises[ei])
        ? [
            {
              day: day.name,
              before: program.days[di].exercises[ei],
              after: exercise,
              key: `${di}:${ei}`,
            },
          ]
        : [],
    ),
  );
  const exercises = [
    ...new Map(program.days.flatMap((d) => d.exercises).map((e) => [e.exerciseId, e])).values(),
  ];
  const edit = (patch: Partial<DoseAdjustment>) => {
    setDelta({ ...delta, ...patch });
    setPreview(false);
  };
  return (
    <div>
      <div className="flex flex-wrap gap-3">
        <label className="flex flex-col gap-1 min-w-0">
          Sesión
          <Select
            className="form-input min-h-11"
            value={delta.day ?? ''}
            onChange={(e) => edit({ day: e.target.value ? Number(e.target.value) : null })}
          >
            <option value="">Todas las sesiones</option>
            {program.days.map((d) => (
              <option key={d.dayIndex} value={d.dayIndex}>
                {d.name}
              </option>
            ))}
          </Select>
        </label>
        <label className="flex flex-col gap-1 min-w-0">
          Ejercicio
          <Select
            className="form-input min-h-11"
            value={delta.exerciseId ?? ''}
            onChange={(e) => edit({ exerciseId: e.target.value || null })}
          >
            <option value="">Todos los ejercicios</option>
            {exercises.map((e) => (
              <option key={e.exerciseId} value={e.exerciseId}>
                {e.exerciseName}
              </option>
            ))}
          </Select>
        </label>
        {(
          [
            { key: 'kg', label: 'Cambio de kg', step: 0.25 },
            { key: 'percent', label: 'Cambio de % TM', step: 0.5 },
            { key: 'reps', label: 'Cambio de reps', step: 1 },
            { key: 'rpe', label: 'Cambio de RPE', step: 0.5 },
            { key: 'rir', label: 'Cambio de RIR', step: 1 },
          ] as const
        ).map((field) => (
          <label className="flex flex-col gap-1 min-w-0" key={field.key}>
            {field.label}
            <NumberInput
              className="w-24 form-input min-h-11"
              min={-100}
              max={100}
              step={field.step}
              value={delta[field.key]}
              onValueChange={(n) => edit({ [field.key]: n })}
              emptyValue={0}
            />
          </label>
        ))}
      </div>
      <p className="text-sm mt-2">Solo cambia los valores ya pautados.</p>
      <button
        type="button"
        className="btn btn-secondary mt-2"
        disabled={
          !Object.entries(delta).some(
            ([key, value]) => !['day', 'exerciseId'].includes(key) && value !== 0,
          )
        }
        onClick={() => setPreview(true)}
      >
        Previsualizar ajustes
      </button>
      {preview && (
        <div className="mt-3">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <p>
              {changed.length === 0
                ? 'No cambia nada'
                : changed.length === 1
                  ? '1 ejercicio cambia'
                  : `${changed.length} ejercicios cambian`}
            </p>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!changed.length}
              onClick={() => {
                onChange(next);
                setDelta(INITIAL);
                setPreview(false);
              }}
            >
              Aplicar al borrador
            </button>
          </div>
          <div className="overflow-auto max-h-96">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <th>Ejercicio</th>
                  <th>Antes</th>
                  <th>Después</th>
                </tr>
              </thead>
              <tbody>
                {changed.map((row) => (
                  <tr key={row.key}>
                    <th className="text-left p-2">
                      {row.day}
                      <br />
                      {row.after.exerciseName}
                    </th>
                    <td className="p-2">
                      <PrescriptionSummary exercise={row.before} />
                    </td>
                    <td className="p-2">
                      <PrescriptionSummary exercise={row.after} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
