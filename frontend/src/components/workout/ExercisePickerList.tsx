import { equipmentLabel } from '@/lib/workout/equipmentOptions';
import { Check, Dumbbell, Plus } from 'lucide-react';
import { VariantSelector } from './variant-selector';
import { MUSCLE_LABEL, type Exercise } from '@/lib/workout/types';
import { exerciseThumb } from '@/lib/workout/exerciseThumb';
import { useFirstFew } from '@/hooks/use-first-few';
import { useProgressiveList } from '@/hooks/useProgressiveList';

interface Props {
  groupedList: Exercise[][];
  aliases: Record<string, string>;
  customGifs: Record<string, string>;
  inUse: { exerciseId: string }[];
  /** The ones just added, which a second tap takes out. */
  fresh: { exerciseId: string }[];
  onRemove: (id: string) => void;
  onAdd: (id: string) => void;
  onCreate: () => void;
  query: string;
  expandedId: string | null;
  toggleExpand: (id: string) => void;
  selectedGrip?: string;
  setSelectedGrip: (value: string | undefined) => void;
  selectedMachine?: string;
  setSelectedMachine: (value: string | undefined) => void;
  finalHistoricalGrips: string[];
  finalHistoricalMachines: string[];
  globalGrips: string[];
  globalMachines: string[];
  handleAddGrip: (value: string) => void;
  handleAddMachine: (value: string) => void;
  handleAddVariant: (id: string) => void;
}

export function ExercisePickerList({
  groupedList,
  aliases,
  customGifs,
  inUse,
  fresh,
  onRemove,
  onAdd,
  onCreate,
  query,
  expandedId,
  toggleExpand,
  selectedGrip,
  setSelectedGrip,
  selectedMachine,
  setSelectedMachine,
  finalHistoricalGrips,
  finalHistoricalMachines,
  globalGrips,
  globalMachines,
  handleAddGrip,
  handleAddMachine,
  handleAddVariant,
}: Props) {
  // «Todos» has ~1,600 exercises: painted in batches as the sheet scrolls.
  const { visible, hasMore, sentinelRef } = useProgressiveList(groupedList, 30);
  const painted = useFirstFew(8);
  return (
    <>
      {groupedList.length === 0 ? (
        <div className="picker-none">
          <p>{query ? `Nada para «${query}»` : 'Nada con estos filtros'}</p>
          {query && (
            <button type="button" className="btn btn-secondary" onClick={onCreate}>
              <Plus size={16} aria-hidden="true" /> Crear «{query}»
            </button>
          )}
        </div>
      ) : (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.15rem',
            paddingBottom: '0.5rem',
          }}
        >
          {visible.slice(0, painted).map((group) => {
            const isGroup = group.length > 1;
            const baseName = isGroup
              ? (aliases[group[0].id] || group[0].name).replace(/\s*\(.*$/, '').trim()
              : null;

            return (
              <div key={group[0].id + '_group'}>
                {isGroup && <div className="picker-group-header">{baseName}</div>}
                <div style={{ paddingLeft: isGroup ? '0.25rem' : '0' }}>
                  {group.map((ex: import('@/lib/workout/types').Exercise) => {
                    const dName = aliases[ex.id] || ex.name;
                    const shortName = isGroup
                      ? dName.replace(/^[^(]*\(\s*/, '').replace(/\)\s*$/, '')
                      : dName;

                    const isExpanded = expandedId === ex.id;
                    const there = inUse.some((e) => e.exerciseId === ex.id);
                    const mine = fresh.some((e) => e.exerciseId === ex.id);

                    return (
                      <div key={ex.id} style={{ display: 'flex', flexDirection: 'column' }}>
                        <div className="picker-row">
                          <button
                            type="button"
                            onClick={() => toggleExpand(ex.id)}
                            aria-expanded={isExpanded}
                            className="picker-exercise-item"
                          >
                            {customGifs[ex.id] !== 'none' && (customGifs[ex.id] || ex.gifUrl) ? (
                              <img
                                src={exerciseThumb(customGifs[ex.id] || ex.gifUrl)}
                                alt=""
                                loading="lazy"
                                className="picker-exercise-thumb"
                              />
                            ) : (
                              <div className="picker-exercise-thumb-placeholder">
                                <Dumbbell size={18} />
                              </div>
                            )}

                            <div className="picker-exercise-info">
                              <div className="picker-exercise-name">
                                {shortName}
                                {ex.custom && <span className="picker-custom-badge">Propio</span>}
                              </div>
                              <div className="picker-exercise-meta">
                                {MUSCLE_LABEL[ex.muscle as keyof typeof MUSCLE_LABEL]} ·{' '}
                                {equipmentLabel(ex.equipment)}
                              </div>
                            </div>
                          </button>
                          <button
                            type="button"
                            className="picker-add"
                            data-added={there || undefined}
                            aria-label={
                              mine
                                ? `Quitar ${dName}`
                                : there
                                  ? `${dName}, ya añadido`
                                  : `Añadir ${dName}`
                            }
                            disabled={there && !mine}
                            onClick={() => (mine ? onRemove(ex.id) : onAdd(ex.id))}
                          >
                            <span>{there ? <Check size={16} /> : <Plus size={16} />}</span>
                          </button>
                        </div>

                        {isExpanded && (
                          <div
                            style={{
                              padding: '1rem',
                              background: 'var(--bg-secondary)',
                              borderBottomLeftRadius: '12px',
                              borderBottomRightRadius: '12px',
                              marginBottom: '0.15rem',
                            }}
                          >
                            {/* Grips */}
                            <div style={{ marginBottom: '1rem' }}>
                              <div
                                style={{
                                  fontSize: '0.85rem',
                                  color: 'var(--text-secondary)',
                                  marginBottom: '0.5rem',
                                  fontWeight: 600,
                                }}
                              >
                                Agarre
                              </div>
                              <VariantSelector
                                type="grip"
                                value={selectedGrip}
                                onChange={(val) => setSelectedGrip(val)}
                                historicalOptions={finalHistoricalGrips}
                                globalOptions={globalGrips}
                                onAddOption={handleAddGrip}
                              />
                            </div>

                            {/* Machine (Input + Chips) */}
                            {(ex.equipment === 'maquina' ||
                              ex.equipment === 'polea' ||
                              ex.equipment === 'multipower') && (
                              <div style={{ marginBottom: '1rem' }}>
                                <div
                                  style={{
                                    fontSize: '0.85rem',
                                    color: 'var(--text-secondary)',
                                    marginBottom: '0.5rem',
                                    fontWeight: 600,
                                  }}
                                >
                                  Máquina / Variante
                                </div>
                                <VariantSelector
                                  type="machine"
                                  value={selectedMachine}
                                  onChange={(val) => setSelectedMachine(val)}
                                  historicalOptions={finalHistoricalMachines}
                                  globalOptions={globalMachines}
                                  onAddOption={handleAddMachine}
                                />
                              </div>
                            )}

                            <button
                              className="btn btn-primary"
                              style={{
                                width: '100%',
                                borderRadius: '8px',
                                padding: '0.75rem',
                                marginTop: '0.5rem',
                              }}
                              onClick={() => handleAddVariant(ex.id)}
                            >
                              {there ? 'Añadir otra vez' : 'Añadir'}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
          {hasMore && <div ref={sentinelRef} aria-hidden="true" style={{ minHeight: 1 }} />}
        </div>
      )}
    </>
  );
}
