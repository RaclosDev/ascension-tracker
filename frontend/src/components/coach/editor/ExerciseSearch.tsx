import { CreateExerciseModal } from '@/components/workout/exercises/CreateExerciseModal';
import { competitionLiftOf } from '@/lib/powerlifting';
import '../../../styles/exercise-search.css';
import { useContext, useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, Check, Dumbbell, Plus, Search, Star } from 'lucide-react';
import toast from 'react-hot-toast';
import { useExerciseCatalog } from '@/lib/workout/catalog-query';
import { BASE_EXERCISES } from '@/lib/workout/exercises';
import {
  useCustomExercises,
  useSaveCustomExercise,
  useWorkoutPreferences,
} from '@/lib/workout/api';
import { searchExercises } from '@/lib/workout/exerciseSearch';
import type { Exercise } from '@/lib/workout/types';
import { defaultItem, useLibraryItems, useSaveLibraryItem } from '@/lib/coach/library';
import { apiErrorMessage } from '@/lib/coach/api';
import { AthleteAvoided } from './prescribing';
import { Select } from '@/components/ui/select';
import { who } from '@/lib/coach/who';
import { exerciseThumb } from '@/lib/workout/exerciseThumb';

const EQUIPMENT_LABEL: Record<string, string> = { maquina: 'máquina' };
const equipmentLabel = (value: string) => {
  const text = EQUIPMENT_LABEL[value] ?? value;
  return text.charAt(0).toLocaleUpperCase('es') + text.slice(1);
};

const NONE: string[] = [];
const plainName = (name: string) =>
  name
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** What was searched and does not exist yet, made without leaving the session. */
function NewExercise({
  name,
  hiddenEquipments,
  onClose,
  onMade,
}: {
  name: string;
  hiddenEquipments: string[];
  onClose: () => void;
  onMade: (exercise: Exercise) => void;
}) {
  const create = useSaveCustomExercise();
  return (
    <CreateExerciseModal
      isOpen
      onClose={onClose}
      initialName={name}
      hiddenEquipments={hiddenEquipments}
      isSubmitting={create.isPending}
      onSubmit={(made) =>
        create.mutate({ ...made, id: Date.now().toString() } as Exercise, {
          onSuccess: onMade,
          onError: () => toast.error('No se ha podido crear el ejercicio'),
        })
      }
    />
  );
}

export function ExerciseSearch({
  onPick,
  limit = 8,
  dragType,
  autoFocus,
  purpose = 'añadir',
  swaps,
  added = NONE,
  shownAside = NONE,
}: {
  onPick: (exercise: Exercise) => void;
  limit?: number;
  /** When set, results can also be dragged; the drop target reads this data type. */
  dragType?: string;
  /** Puts the cursor in the search box as soon as it appears. */
  autoFocus?: boolean;
  /** What picking a result does, for the label of the search box. */
  purpose?: string;
  /** Picking puts it in another's place instead of adding it. */
  swaps?: boolean;
  /** Already in the session: marked, and still there to add again. */
  added?: string[];
  /** Listed beside the search: not repeated until something is typed. */
  shownAside?: string[];
}) {
  const list = useRef<HTMLUListElement>(null);
  const box = useRef<HTMLInputElement>(null);
  const avoided = useContext(AthleteAvoided);
  const { data: catalog = [] } = useExerciseCatalog();
  const { data: custom = [] } = useCustomExercises();
  const items = useLibraryItems();
  const mark = useSaveLibraryItem();
  const [query, setQuery] = useState('');
  const [equipment, setEquipment] = useState('');
  const [favorites, setFavorites] = useState(false);
  const [creating, setCreating] = useState(false);
  const { data: prefs } = useWorkoutPreferences();
  const hiddenEquipments = prefs?.hiddenEquipments ?? [];
  const all = useMemo(() => {
    const seen = new Set<string>();
    return [...custom, ...BASE_EXERCISES, ...catalog].filter((ex) => {
      if (seen.has(ex.id)) return false;
      // The English copy of a competition lift duplicates the Spanish one, which always exists.
      if (ex.id.startsWith('ex-') && competitionLiftOf(ex.id)) return false;
      seen.add(ex.id);
      return true;
    });
  }, [custom, catalog]);
  const itemFor = (id: string) =>
    items.data?.find((item) => item.type === 'EXERCISE' && item.id === id);
  // The order it opened with: what is picked must not jump up under the mouse.
  const [order, setOrder] = useState(items.data);
  if (!order && items.data) setOrder(items.data);
  const orderOf = (id: string) => order?.find((item) => item.type === 'EXERCISE' && item.id === id);
  const searching = query.trim().length > 0;
  const candidates = all.filter((ex) => {
    if (hiddenEquipments.includes(ex.equipment) && !ex.custom) return false;
    if (equipment && ex.equipment !== equipment) return false;
    if (!searching && !favorites && !equipment && shownAside.includes(ex.id)) return false;
    if (favorites && !itemFor(ex.id)?.favorite) return false;
    return true;
  });
  // Best match first ("facepull" finds the face pull, "banca" the competition bench);
  // equal matches go favourites, competition lifts, then the most recently used.
  const results = searchExercises(candidates, query, {
    tieBreak: (a, b) =>
      Number(!!orderOf(b.id)?.favorite) - Number(!!orderOf(a.id)?.favorite) ||
      (searching ? Number(!!competitionLiftOf(b.id)) - Number(!!competitionLiftOf(a.id)) : 0) ||
      (orderOf(b.id)?.lastUsed ?? '').localeCompare(orderOf(a.id)?.lastUsed ?? ''),
  }).slice(0, limit);
  const pick = (ex: Exercise) => {
    onPick(ex);
    setQuery('');
    if (items.isSuccess)
      mark.mutate({ ...defaultItem('EXERCISE', ex.id), ...itemFor(ex.id), used: true });
  };
  const focusResult = (index: number) =>
    list.current?.querySelectorAll<HTMLButtonElement>('[data-result]')[index]?.focus();
  return (
    <div className="exs">
      {creating && (
        <NewExercise
          name={query.trim()}
          hiddenEquipments={hiddenEquipments}
          onClose={() => setCreating(false)}
          onMade={(made) => {
            setCreating(false);
            pick(made);
          }}
        />
      )}
      <label className="exs-field">
        <Search size={16} aria-hidden />
        <input
          ref={box}
          type="search"
          autoFocus={autoFocus}
          aria-label={`Buscar ejercicio para ${purpose}`}
          placeholder="Nombre o etiqueta del ejercicio"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && query.trim() && results[0]) {
              e.preventDefault();
              pick(results[0]);
            } else if (e.key === 'ArrowDown' && results.length) {
              e.preventDefault();
              focusResult(0);
            }
          }}
        />
      </label>
      <div className="exs-filters">
        <Select
          className="exs-equipment"
          aria-label="Material"
          value={equipment}
          onChange={(e) => setEquipment(e.target.value)}
        >
          <option value="">Todo el material</option>
          {[...new Set(all.map((ex) => ex.equipment))]
            .filter((value) => !hiddenEquipments.includes(value))
            .sort()
            .map((value) => (
              <option key={value} value={value}>
                {equipmentLabel(value)}
              </option>
            ))}
        </Select>
        <button
          type="button"
          className="exs-chip"
          aria-pressed={favorites}
          onClick={() => setFavorites(!favorites)}
        >
          <Star size={14} fill={favorites ? 'currentColor' : 'none'} aria-hidden /> Solo favoritos
        </button>
      </div>
      <p className="exs-hint">
        {query.trim() && results[0]
          ? `Intro ${swaps ? 'pone' : 'añade'} «${results[0].name}» · flecha abajo para recorrer`
          : results.length
            ? 'Favoritos y recientes primero'
            : ''}
      </p>
      <ul ref={list} className="exs-results" aria-label="Resultados">
        {!results.length && (
          <li className="exs-none">
            {query.trim()
              ? `Nada coincide con «${query.trim()}».`
              : 'Nada coincide con esos filtros.'}
          </li>
        )}
        {results.map((ex, index) => {
          const favorite = itemFor(ex.id)?.favorite ?? false;
          const vetoed = avoided.some((item) => item.exerciseId === ex.id);
          return (
            <li
              key={ex.id}
              className="exs-row"
              draggable={!!dragType}
              onDragStart={(e) => {
                if (!dragType) return;
                e.dataTransfer.setData(
                  dragType,
                  JSON.stringify({ kind: 'exercise', id: ex.id, name: ex.name }),
                );
                e.dataTransfer.effectAllowed = 'copy';
              }}
            >
              <button
                type="button"
                data-result
                className="exs-pick"
                aria-label={ex.name}
                aria-describedby={`exs-meta-${ex.id}`}
                onClick={(e) => {
                  pick(ex);
                  // With the keyboard the next one is typed: a second Enter added the same again.
                  if (e.detail === 0) box.current?.focus();
                }}
                onKeyDown={(e) => {
                  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
                  e.preventDefault();
                  focusResult(index + (e.key === 'ArrowDown' ? 1 : -1));
                }}
              >
                <span className="exs-thumb" aria-hidden="true">
                  {ex.gifUrl ? (
                    <img src={exerciseThumb(ex.gifUrl)} alt="" loading="lazy" />
                  ) : (
                    <Dumbbell size={15} />
                  )}
                </span>
                <span className="exs-name">
                  {ex.name}
                  <small id={`exs-meta-${ex.id}`} data-vetoed={vetoed || undefined}>
                    {vetoed
                      ? `Vetado para este ${who.one}`
                      : `${equipmentLabel(ex.equipment)}${ex.custom ? ' · propio' : ''}`}
                  </small>
                </span>
                {added.includes(ex.id) ? (
                  <Check size={16} aria-hidden className="exs-added" />
                ) : swaps ? (
                  <ArrowLeftRight size={16} aria-hidden />
                ) : (
                  <Plus size={16} aria-hidden />
                )}
              </button>
              <button
                type="button"
                className="exs-star"
                aria-label={`Favorito: ${ex.name}`}
                aria-pressed={favorite}
                disabled={!items.isSuccess || mark.isPending}
                onClick={() =>
                  mark.mutate(
                    { ...defaultItem('EXERCISE', ex.id), ...itemFor(ex.id), favorite: !favorite },
                    {
                      onError: (error) =>
                        toast.error(apiErrorMessage(error, 'No se pudo guardar el favorito')),
                    },
                  )
                }
              >
                <Star size={15} fill={favorite ? 'currentColor' : 'none'} aria-hidden />
              </button>
            </li>
          );
        })}
        {searching && !all.some((ex) => plainName(ex.name) === plainName(query)) && (
          <li className="exs-new">
            <button type="button" className="btn btn-secondary" onClick={() => setCreating(true)}>
              <Plus size={16} aria-hidden /> Crear «{query.trim()}»
            </button>
          </li>
        )}
      </ul>
    </div>
  );
}
