import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../../api/client';

export interface SavedReply {
  id: string;
  body: string;
  createdAt: string;
}

const key = ['coach', 'saved-replies'];

/** The texts the coach keeps to answer with; read once the list is opened. */
export const useSavedReplies = (enabled: boolean) =>
  useQuery({
    queryKey: key,
    queryFn: async ({ signal }) =>
      (await api.get<SavedReply[]>('/coach/saved-replies', { signal })).data,
    enabled,
  });

export function useSaveReply() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: async (body: string) =>
      (await api.post<SavedReply[]>('/coach/saved-replies', { body })).data,
    // A list asked for before must not land on top of this one.
    onMutate: () => cache.cancelQueries({ queryKey: key }),
    onSuccess: (saved) => cache.setQueryData(key, saved),
    onError: () => cache.invalidateQueries({ queryKey: key }),
  });
}

export function useDeleteSavedReply() {
  const cache = useQueryClient();
  return useMutation({
    onMutate: () => cache.cancelQueries({ queryKey: key }),
    mutationFn: (id: string) => api.delete(`/coach/saved-replies/${id}`),
    onSuccess: (_, id) =>
      cache.setQueryData<SavedReply[]>(key, (saved) => saved?.filter((reply) => reply.id !== id)),
    // It may be gone already, deleted from another device.
    onError: () => cache.invalidateQueries({ queryKey: key }),
  });
}
