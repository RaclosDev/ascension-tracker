import { useState } from 'react';
import toast from 'react-hot-toast';
import {
  CATEGORIES,
  cleanTags,
  SHELVES,
  useSaveLibraryItem,
  type LibraryItem,
} from '@/lib/coach/library';
import { apiErrorMessage } from '@/lib/coach/api';
import { Select } from '@/components/ui/select';

const TAG_MAX = 40;

/** How a library resource is filed: its type, tags, equipment and length. */
export function LibraryItemFields({
  item,
  size = 'SESSION',
  onDone,
}: {
  item: LibraryItem;
  /** What it is by its size: a block of weeks cannot be filed as a session. */
  size?: (typeof SHELVES)[number];
  onDone: () => void;
}) {
  // Only what was touched: starring the resource meanwhile is kept, and so is what was typed.
  const [edits, setEdits] = useState<Partial<LibraryItem>>({});
  const value = { ...item, ...edits };
  const setValue = (next: Partial<LibraryItem>) => setEdits({ ...edits, ...next });
  const save = useSaveLibraryItem();
  const long = cleanTags(value.tags).find((tag) => tag.length > TAG_MAX);
  return (
    <form
      className="coach-library-fields"
      onSubmit={(event) => {
        event.preventDefault();
        if (long) {
          toast.error(
            `La etiqueta «${long.slice(0, 20)}…» es muy larga: ${TAG_MAX} letras como mucho`,
          );
          return;
        }
        save.mutate(
          { ...value, tags: cleanTags(value.tags) },
          {
            onSuccess: () => {
              toast.success('Clasificación guardada');
              onDone();
            },
            onError: (error) =>
              toast.error(apiErrorMessage(error, 'No se pudo guardar la clasificación')),
          },
        );
      }}
    >
      <label>
        Tipo
        <Select
          className="form-input"
          value={value.category}
          onChange={(e) => setValue({ category: e.target.value as LibraryItem['category'] })}
        >
          {SHELVES.slice(SHELVES.indexOf(size)).map((id) => (
            <option key={id} value={id}>
              {CATEGORIES[id]}
            </option>
          ))}
        </Select>
      </label>
      <label>
        Etiquetas (separadas por comas)
        <input
          className="form-input"
          maxLength={491}
          aria-invalid={!!long || undefined}
          value={value.tags.join(',')}
          onChange={(e) => setValue({ tags: e.target.value.split(',').slice(0, 12) })}
        />
      </label>
      <label>
        Material
        <input
          className="form-input"
          maxLength={120}
          value={value.equipment}
          onChange={(e) => setValue({ equipment: e.target.value })}
        />
      </label>
      <label>
        Duración (min)
        <input
          className="form-input"
          type="number"
          min={1}
          max={300}
          value={value.minutes ?? ''}
          onChange={(e) => setValue({ minutes: e.target.value ? Number(e.target.value) : null })}
        />
      </label>
      <div>
        <button type="submit" className="btn btn-primary" disabled={save.isPending}>
          Guardar
        </button>
        <button type="button" className="btn btn-secondary" onClick={onDone}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
