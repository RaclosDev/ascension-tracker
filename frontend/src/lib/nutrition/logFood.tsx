import toast from 'react-hot-toast';
import api from '../../api/client';
import type { FoodLog } from '../../types/api';
import { sendOrKeep } from '../pendingWrites';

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
  toast.success(
    (t) => (
      <span className="flex items-center gap-3">
        <span>{notice}</span>
        <button
          type="button"
          className="undo-notice"
          onClick={() => {
            toast.dismiss(t.id);
            void api
              .delete(`/nutrition/logs/${id}`)
              .then(() => refresh?.())
              .catch(() => toast.error('No se ha podido deshacer'));
          }}
        >
          Deshacer
        </button>
      </span>
    ),
    { duration: 5000 },
  );
}
