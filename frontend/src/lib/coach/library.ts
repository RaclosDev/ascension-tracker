import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/api/client';
import { normalizeText } from '@/utils/searchHelper';
import type { ProgramSummary } from './coachPrograms';
export interface LibraryItem {
  type: 'PROGRAM' | 'EXERCISE';
  id: string;
  favorite: boolean;
  category: 'PROGRAM' | 'WEEK' | 'SESSION' | 'BLOCK' | 'EXERCISE';
  tags: string[];
  minutes: number | null;
  equipment: string;
  lastUsed: string | null;
  used?: boolean;
}
export const CATEGORIES = { PROGRAM: 'Bloque', WEEK: 'Semana', SESSION: 'Sesión' };
export const defaultItem = (type: LibraryItem['type'], id: string): LibraryItem => ({
  type,
  id,
  favorite: false,
  category: type,
  tags: [],
  minutes: null,
  equipment: '',
  lastUsed: null,
});
type Size = Pick<ProgramSummary, 'weeks' | 'dayCount'>;
export const programCategory = (p: Size) =>
  p.weeks === 1 ? (p.dayCount === 1 ? 'SESSION' : 'WEEK') : 'PROGRAM';
type Shelf = ReturnType<typeof programCategory>;
/** From the smallest up: something can be filed above its size, never below it. */
export const SHELVES: Shelf[] = ['SESSION', 'WEEK', 'PROGRAM'];
export const SHELF_TAB = { SESSION: 'sesiones', WEEK: 'semanas', PROGRAM: 'programas' } as const;
/** Where a resource is: where the coach filed it, unless it has outgrown that. */
export function programShelf(p: Size, item?: Pick<LibraryItem, 'category'>): Shelf {
  const size = programCategory(p);
  const filed = item?.category === 'BLOCK' ? 'PROGRAM' : item?.category;
  return filed && filed !== 'EXERCISE' && SHELVES.indexOf(filed) > SHELVES.indexOf(size)
    ? filed
    : size;
}

/** Tags as they are kept: without the «#» they are shown with, and each of them once. */
export function cleanTags(tags: string[]) {
  const seen = new Set<string>();
  return tags
    .map((tag) => tag.trim().replace(/^#+\s*/, ''))
    .filter((tag) => {
      const same = normalizeText(tag);
      if (!same || seen.has(same)) return false;
      seen.add(same);
      return true;
    });
}
const key = ['coach', 'library-items'];
export const useLibraryItems = () =>
  useQuery({
    queryKey: key,
    queryFn: async () => (await api.get<LibraryItem[]>('/coach/library-items')).data,
  });
export function useSaveLibraryItem() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: async (item: LibraryItem) =>
      (await api.put<LibraryItem[]>('/coach/library-items', item)).data,
    onSuccess: (items) => cache.setQueryData(key, items),
  });
}
