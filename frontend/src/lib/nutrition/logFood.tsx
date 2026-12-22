import toast from 'react-hot-toast';
import api from '../../api/client';
import type { FoodLog } from '../../types/api';
import { sendOrKeep } from '../pendingWrites';
import { undoNotice } from '../undoNotice';

/** Writes a food down in the diary, says where and offers to take it back; without a network it waits here. */
export async function logFood(
  entry: Record<string, unknown>,
  notice: string,
  /** Reads the diary again once taken back. */
  refresh: (() => unknown) | undefined,
): Promise<void> {
  const saved = await sendOrKeep<FoodLog | undefined>('/nutrition/logs', entry);
  if (!saved) return;
  const id = saved.data?.id;
  if (id == null) {
    toast.success(notice);
    return;
  }
  undoNotice(notice, () => api.delete(`/nutrition/logs/${id}`).then(() => refresh?.()));
}
