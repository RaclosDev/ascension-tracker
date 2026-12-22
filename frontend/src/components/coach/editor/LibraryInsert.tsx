import {
  defaultItem,
  programCategory,
  useLibraryItems,
  useSaveLibraryItem,
} from '@/lib/coach/library';
import { useState } from 'react';
import { Star } from 'lucide-react';
import {
  useCoachPrograms,
  useCoachProgram,
  type ProgramDay,
  type ProgramExercise,
  type ProgramSummary,
} from '@/lib/coach/coachPrograms';
import { WEEKDAY_LABELS } from '@/lib/coach/weekdays';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Select } from '@/components/ui/select';
import { doseText } from '@/lib/coach/prescription';

type Shelf = 'SESSION' | 'WEEK' | 'PROGRAM';
const SHELVES: [Shelf, string][] = [
  ['SESSION', 'Sesiones'],
  ['WEEK', 'Semanas'],
  ['PROGRAM', 'Bloques'],
];

/** The coach's templates on one side, the sessions of the chosen one on the other, ready to add. */
export function LibraryInsert({
  onInsert,
  onAddExercises,
}: {
  onInsert: (days: ProgramDay[]) => void;
  /** Adds loose exercises of a saved session to a day, keeping what the day already has. */
  onAddExercises: (dayIndex: number, exercises: ProgramExercise[]) => void;
}) {
  const library = useCoachPrograms();
  const [pickedId, setId] = useState('');
  /** Where each session of the template goes, and which of its exercises were ticked. */
  const [targets, setTargets] = useState<Record<number, number>>({});
  const [picked, setPicked] = useState<Record<number, number[]>>({});
  const [query, setQuery] = useState('');
  const [favorites, setFavorites] = useState(false);
  const [shelf, setShelf] = useState<Shelf>('SESSION');
  const [maxMinutes, setMaxMinutes] = useState('');
  const items = useLibraryItems();
  const track = useSaveLibraryItem();
  const itemFor = (id: string) => items.data?.find((i) => i.type === 'PROGRAM' && i.id === id);
  const used = () => {
    if (items.isSuccess)
      track.mutate({ ...defaultItem('PROGRAM', id), ...itemFor(id), used: true });
  };
  const ready = (library.data ?? []).filter((p) => p.status !== 'DRAFT');
  // The same shelves as the library, only those with something on them.
  const shelfOf = (p: ProgramSummary): Shelf => {
    const saved = itemFor(p.id)?.category;
    const category = saved && saved !== 'EXERCISE' ? saved : programCategory(p);
    return category === 'SESSION' || category === 'WEEK' ? category : 'PROGRAM';
  };
  const shelves = SHELVES.filter(([key]) => ready.some((p) => shelfOf(p) === key));
  const open = shelves.some(([key]) => key === shelf) ? shelf : shelves[0]?.[0];
  const templates = ready
    .filter(
      (p) =>
        shelfOf(p) === open &&
        (!maxMinutes ||
          (itemFor(p.id)?.minutes != null && itemFor(p.id)!.minutes! <= Number(maxMinutes))) &&
        [p.name, ...(itemFor(p.id)?.tags ?? []), itemFor(p.id)?.equipment ?? '']
          .join(' ')
          .toLocaleLowerCase()
          .includes(query.toLocaleLowerCase()) &&
        (!favorites || itemFor(p.id)?.favorite),
    )
    .sort(
      (a, b) =>
        Number(!!itemFor(b.id)?.favorite) - Number(!!itemFor(a.id)?.favorite) ||
        (itemFor(b.id)?.lastUsed ?? '').localeCompare(itemFor(a.id)?.lastUsed ?? ''),
    );
  // The first one is already open: half the panel asking to pick one said nothing.
  const id = templates.some((p) => p.id === pickedId) ? pickedId : (templates[0]?.id ?? '');
  const source = useCoachProgram(id || null);
  const days = source.data?.days ?? [];
  const weeks = [...new Set(days.map((d) => d.week))];
  return (
    <details data-tour="library-insert" className="lib-insert" open>
      <summary>Tus plantillas</summary>
      <div className="lib-insert-body">
        <div className="lib-insert-list">
          {shelves.length > 1 && open && (
            <SegmentedControl
              value={open}
              onChange={(next) => {
                setShelf(next as Shelf);
                setId('');
              }}
              options={shelves.map(([value, label]) => ({ value, label }))}
            />
          )}
          <div className="lib-insert-filters">
            <input
              className="form-input"
              type="search"
              aria-label="Buscar plantilla por nombre, etiqueta o material"
              placeholder="Buscar"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button
              type="button"
              className="lib-insert-fav"
              aria-pressed={favorites}
              title="Solo favoritas"
              aria-label="Solo favoritas"
              onClick={() => setFavorites(!favorites)}
            >
              <Star size={16} aria-hidden />
            </button>
            <input
              className="form-input lib-insert-minutes"
              type="number"
              min={1}
              max={300}
              aria-label="Duración máxima en minutos"
              title="Duración máxima en minutos"
              placeholder="Hasta… min"
              value={maxMinutes}
              onChange={(e) => setMaxMinutes(e.target.value)}
            />
          </div>
          {library.isError && (
            <p role="alert">
              No se pudo cargar la biblioteca.{' '}
              <button
                className="btn btn-secondary"
                type="button"
                onClick={() => void library.refetch()}
              >
                Reintentar
              </button>
            </p>
          )}
          {library.isSuccess && templates.length === 0 && (
            <p className="week-panel-hint">
              {ready.length
                ? 'Ninguna plantilla coincide con el filtro.'
                : 'Aún no tienes plantillas listas. Guarda un bloque en la biblioteca para reutilizarlo aquí.'}
            </p>
          )}
          <ul>
            {templates.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  aria-pressed={id === p.id}
                  onClick={() => {
                    setId(p.id);
                    setTargets({});
                    setPicked({});
                  }}
                >
                  <strong>{p.name}</strong>
                  <small>
                    {p.dayCount} {p.dayCount === 1 ? 'sesión' : 'sesiones'}
                    {itemFor(p.id)?.minutes != null && ` · ${itemFor(p.id)!.minutes} min`}
                  </small>
                  {itemFor(p.id)?.favorite && (
                    <Star className="lib-insert-star" size={13} aria-label="Favorita" />
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="lib-insert-detail">
          {source.isFetching && (
            <p role="status" className="state-loading">
              Cargando plantilla…
            </p>
          )}
          {source.isError && <p role="alert">No se pudo cargar la plantilla.</p>}
          {source.data &&
            weeks.map((week) => (
              <section key={week} className="lib-insert-week">
                <header>
                  <strong>{weeks.length > 1 ? `Semana ${week}` : source.data.name}</strong>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={source.isFetching}
                    onClick={() => {
                      used();
                      onInsert(
                        structuredClone(days.filter((d) => d.week === week)).map((d) => ({
                          ...d,
                          week: 1,
                        })),
                      );
                    }}
                  >
                    Insertar semana completa
                  </button>
                </header>
                <ul className="week-last">
                  {days.map((d, i) => {
                    if (d.week !== week) return null;
                    const ticked = picked[i] ?? [];
                    const target = targets[i] ?? d.dayIndex;
                    return (
                      <li key={i}>
                        <div className="lib-insert-day">
                          <strong>{d.name || 'Sesión sin nombre'}</strong>
                          <small>
                            {d.exercises.length}{' '}
                            {d.exercises.length === 1 ? 'ejercicio' : 'ejercicios'}
                          </small>
                        </div>
                        <ol>
                          {d.exercises.map((e, n) => (
                            <li key={n}>
                              <label className="lib-insert-ex">
                                <input
                                  type="checkbox"
                                  checked={ticked.includes(n)}
                                  onChange={(event) =>
                                    setPicked({
                                      ...picked,
                                      [i]: event.target.checked
                                        ? [...ticked, n].sort((a, b) => a - b)
                                        : ticked.filter((x) => x !== n),
                                    })
                                  }
                                />
                                <span>{e.exerciseName ?? e.exerciseId}</span>
                                <small>{doseText(e)}</small>
                              </label>
                            </li>
                          ))}
                        </ol>
                        <div className="lib-insert-add">
                          <Select
                            className="form-input"
                            aria-label={`Día de destino de ${d.name || 'la sesión'}`}
                            value={target}
                            onChange={(e) =>
                              setTargets({ ...targets, [i]: Number(e.target.value) })
                            }
                          >
                            {WEEKDAY_LABELS.map((label, n) => (
                              <option key={label} value={n + 1}>
                                {label}
                              </option>
                            ))}
                          </Select>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            disabled={source.isFetching}
                            onClick={() => {
                              used();
                              if (ticked.length) {
                                onAddExercises(
                                  target,
                                  d.exercises.filter((_, n) => ticked.includes(n)),
                                );
                                setPicked({ ...picked, [i]: [] });
                              } else
                                onInsert([{ ...structuredClone(d), week: 1, dayIndex: target }]);
                            }}
                          >
                            {ticked.length
                              ? `Añadir ${ticked.length} ${ticked.length === 1 ? 'ejercicio' : 'ejercicios'}`
                              : 'Añadir sesión'}
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
        </div>
      </div>
    </details>
  );
}
