import { useState } from 'react';
import { Plus, X } from 'lucide-react';

export interface ExerciseVariantsTabProps {
  globalGrips: string[];
  globalMachines: string[];
  onAddGrip: (grip: string) => void;
  onRemoveGrip: (grip: string) => void;
  onAddMachine: (machine: string) => void;
  onRemoveMachine: (machine: string) => void;
}

function VariantGroup({
  title,
  kind,
  items,
  onAdd,
  onRemove,
}: {
  title: string;
  kind: 'agarre' | 'máquina';
  items: string[];
  onAdd: (value: string) => void;
  onRemove: (value: string) => void;
}) {
  const [draft, setDraft] = useState('');
  const value = draft.trim();
  return (
    <section className="ex-variants-group">
      <h3>{title}</h3>
      {items.length > 0 && (
        <ul>
          {items.map((item) => (
            <li key={item}>
              {item}
              <button
                type="button"
                onClick={() => onRemove(item)}
                aria-label={`Eliminar ${kind} ${item}`}
              >
                <X size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!value) return;
          onAdd(value);
          setDraft('');
        }}
      >
        <input
          value={draft}
          maxLength={60}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={`Añadir ${kind}…`}
          aria-label={`Añadir ${kind}`}
          className="form-input"
        />
        <button type="submit" disabled={!value} aria-label={`Guardar ${kind}`}>
          <Plus size={18} />
        </button>
      </form>
    </section>
  );
}

export function ExerciseVariantsTab({
  globalGrips,
  globalMachines,
  onAddGrip,
  onRemoveGrip,
  onAddMachine,
  onRemoveMachine,
}: ExerciseVariantsTabProps) {
  return (
    <div className="ex-variants">
      <VariantGroup
        title="Agarres"
        kind="agarre"
        items={globalGrips}
        onAdd={onAddGrip}
        onRemove={onRemoveGrip}
      />
      <VariantGroup
        title="Máquinas"
        kind="máquina"
        items={globalMachines}
        onAdd={onAddMachine}
        onRemove={onRemoveMachine}
      />
    </div>
  );
}
