import '../../styles/quick-jump.css';
import { useId, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { Library, Search } from 'lucide-react';
import { personName, useCoachClients } from '@/lib/coach/api';
import { athleteParts, clientHref } from '@/lib/coach/workspace';
import { useCoachPrograms } from '@/lib/coach/coachPrograms';
import { programCategory } from '@/lib/coach/library';
import { useCoachRecipes } from '@/lib/coach/coachRecipes';
import { useNutritionTemplates } from '@/lib/coach/nutritionTemplates';
import { libraryTabs } from '@/lib/coach/libraryTabs';
import { useClientTerm, useShowsTraining } from '@/lib/coach/terms';
import { normalizeText } from '@/utils/searchHelper';
import { Dialog, DialogContent, DialogTitle } from '../ui/dialog';
import { ClientAvatar } from './ClientAvatar';

const SHOWN = 8;

/** «diego pauta» opens that part of Diego's file: each by the words it answers to. */
const PARTS: {
  id: string;
  label: string;
  words: string;
  of?: keyof ReturnType<typeof athleteParts>;
}[] = [
  { id: 'semana', label: 'Planificación', words: 'semana planificacion', of: 'training' },
  { id: 'entrenamiento', label: 'Plantillas de entreno', words: 'plantillas', of: 'training' },
  { id: 'entrenos', label: 'Entrenos hechos', words: 'entrenos', of: 'training' },
  { id: 'powerlifting', label: 'Powerlifting', words: 'powerlifting marcas', of: 'training' },
  { id: 'pauta', label: 'Pauta de nutrición', words: 'pauta dieta', of: 'nutritionService' },
  {
    id: 'nutricion',
    label: 'Diario de comidas',
    words: 'nutricion diario comidas',
    of: 'nutritionService',
  },
  { id: 'progreso', label: 'Tracking semanal', words: 'progreso tracking', of: 'shared' },
  { id: 'metricas', label: 'Métricas', words: 'metricas peso pasos', of: 'shared' },
  { id: 'revisiones', label: 'Seguimientos', words: 'seguimientos revisiones' },
  { id: 'gestion', label: 'Ajustes', words: 'ajustes permisos' },
];
/** Shorter, half the parts would answer to any surname. */
const PART_LETTERS = 3;
/** From here on the library answers too, by the name of each thing in it. */
const LIBRARY_LETTERS = 2;
const KIND = { SESSION: 'Sesión', WEEK: 'Semana', PROGRAM: 'Bloque' };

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
  const training = useShowsTraining();
  const shelves: Place[] = libraryTabs(training).map((tab) => ({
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
  const reads = typed.length >= LIBRARY_LETTERS;
  const programs = useCoachPrograms(reads && training).data;
  const templates = useNutritionTemplates(reads).data;
  const recipes = useCoachRecipes(reads).data;
  const library: Place[] = reads
    ? [
        ...((training && programs) || []).map((p) => ({
          to: `/entrenador/programas/${encodeURIComponent(p.id)}`,
          name: p.name,
          inside: KIND[programCategory(p)],
          icon: <Library />,
        })),
        ...(templates ?? []).map((t) => ({
          to: `/entrenador/pautas/${encodeURIComponent(t.id)}`,
          name: t.name,
          inside: 'Pauta',
          icon: <Library />,
        })),
        ...(recipes ?? []).map((r) => ({
          to: `/entrenador/recetas?editar=${encodeURIComponent(r.id)}`,
          name: r.name,
          inside: 'Receta',
          icon: <Library />,
        })),
      ]
    : [];
  // A shelf of the library answers only to how its words start: «ana» is not «semanas».
  const pick = (list: Place[]) =>
    typed
      ? list
          .map((item) => ({ item, order: rank(`${item.name} ${item.words ?? ''}`, typed) }))
          .filter(({ item, order }) => order >= 0 && (order < 2 || !item.inside))
          .sort((a, b) => a.order - b.order)
          .map(({ item }) => item)
      : list;
  const words = typed.split(/\s+/);
  const last = words.at(-1) ?? '';
  const asked = words.length > 1 && last.length >= PART_LETTERS ? words.slice(0, -1).join(' ') : '';
  // With two athletes of that name both are there, to choose.
  const inside: Place[] = !asked
    ? []
    : clients
        .filter((link) => [0, 1].includes(rank(personName(link.client), asked)))
        .flatMap((link) =>
          PARTS.filter(
            (part) =>
              (!part.of || athleteParts(link)[part.of]) &&
              part.words.split(' ').some((word) => word.startsWith(last)),
          ).map((part) => ({
            to: clientHref(link.linkId, part.id),
            name: personName(link.client),
            inside: part.label,
            icon: <ClientAvatar client={link.client} />,
          })),
        )
        .slice(0, SHOWN);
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
    ...inside,
    ...pick(typed ? [...screens, ...shelves] : screens),
    ...pick(library).slice(0, SHOWN),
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
