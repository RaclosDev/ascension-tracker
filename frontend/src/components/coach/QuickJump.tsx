import '../../styles/quick-jump.css';
import { useId, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { Library, Search } from 'lucide-react';
import { personName, useCoachClients } from '@/lib/coach/api';
import { clientHref } from '@/lib/coach/workspace';
import { libraryTabs } from '@/lib/coach/libraryTabs';
import { useClientTerm, useShowsTraining } from '@/lib/coach/terms';
import { normalizeText } from '@/utils/searchHelper';
import { Dialog, DialogContent, DialogTitle } from '../ui/dialog';
import { ClientAvatar } from './ClientAvatar';

const SHOWN = 8;

interface Place {
  to: string;
  name: string;
  icon: ReactNode;
  /** Other names it answers to, and where it is; only looked into once something is typed. */
  words?: string;
  inside?: string;
}

/** How well a name answers what is typed: a word that starts with it before one that only has it inside. */
const rank = (name: string, typed: string) => {
  const text = normalizeText(name);
  if (text.startsWith(typed)) return 0;
  const words = text.split(/\s+/);
  if (words.some((word) => word.startsWith(typed))) return 1;
  // «maria angeles» is «María de los Ángeles».
  if (typed.split(/\s+/).every((part) => words.some((word) => word.startsWith(part)))) return 1;
  return text.includes(typed) ? 2 : -1;
};

/**
 * Any athlete or screen from the keyboard. Nothing of an athlete is read until they are chosen: every
 * read of theirs is written down for them to see.
 */
export default function QuickJump({
  screens,
  onGo,
  onClose,
}: {
  screens: Place[];
  onGo: (to: string) => void;
  onClose: () => void;
}) {
  const clients = useCoachClients(true).data ?? [];
  const term = useClientTerm();
  const shelves: Place[] = libraryTabs(useShowsTraining()).map((tab) => ({
    to: `/entrenador/planificacion?pestana=${tab.id}`,
    name: tab.label,
    words: tab.words,
    inside: 'Biblioteca',
    icon: <Library />,
  }));
  const { pathname, search } = useLocation();
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const id = useId();
  // From one athlete's section to the same one of another, which is how they are compared.
  const section = pathname.startsWith('/entrenador/atletas/')
    ? (new URLSearchParams(search).get('seccion') ?? undefined)
    : undefined;
  const typed = normalizeText(query);
  // A shelf of the library answers only to how its words start: «ana» is not «semanas».
  const pick = (list: Place[]) =>
    typed
      ? list
          .map((item) => ({ item, order: rank(`${item.name} ${item.words ?? ''}`, typed) }))
          .filter(({ item, order }) => order >= 0 && (order < 2 || !item.inside))
          .sort((a, b) => a.order - b.order)
          .map(({ item }) => item)
      : list;
  const places = [
    ...pick(
      clients
        .filter((link) => !pathname.startsWith(`/entrenador/atletas/${link.linkId}`))
        .map((link) => ({
          to: clientHref(link.linkId, section),
          name: personName(link.client),
          icon: <ClientAvatar client={link.client} />,
        })),
    ).slice(0, SHOWN),
    ...pick(typed ? [...screens, ...shelves] : screens),
  ];
  const chosen = Math.min(at, places.length - 1);
  const go = (place: Place | undefined) => {
    if (!place) return;
    onClose();
    onGo(place.to);
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="quick-jump" aria-describedby={undefined}>
        <DialogTitle className="sr-only">Ir a</DialogTitle>
        <label className="quick-jump-field">
          <Search size={18} aria-hidden />
          <input
            type="text"
            autoFocus
            autoComplete="off"
            spellCheck={false}
            role="combobox"
            aria-expanded
            aria-controls={id}
            aria-activedescendant={places.length ? `${id}-${chosen}` : undefined}
            aria-label={`Buscar ${term.one} o pantalla`}
            placeholder={`Buscar ${term.one} o pantalla`}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setAt(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                go(places[chosen]);
              } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && places.length) {
                e.preventDefault();
                const next =
                  (chosen + (e.key === 'ArrowDown' ? 1 : -1) + places.length) % places.length;
                setAt(next);
                document.getElementById(`${id}-${next}`)?.scrollIntoView?.({ block: 'nearest' });
              }
            }}
          />
        </label>
        <ul id={id} role="listbox" aria-label="Resultados" className="quick-jump-list">
          {places.map((place, i) => (
            <li
              key={place.to}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === chosen}
              onPointerMove={() => setAt(i)}
              onClick={() => go(place)}
            >
              <span className="quick-jump-icon" aria-hidden>
                {place.icon}
              </span>
              {place.name}
              {place.inside && <small>{place.inside}</small>}
            </li>
          ))}
        </ul>
        {!places.length && <p className="quick-jump-none">Nada coincide con «{query.trim()}».</p>}
      </DialogContent>
    </Dialog>
  );
}
