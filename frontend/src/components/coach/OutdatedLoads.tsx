import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { formatShortDate } from '@/components/ui/date-picker';
import { apiErrorMessage } from '@/lib/coach/api';
import { outdatedLoadsQuery, useRefreshLoads, type OutdatedLoads } from '@/lib/coach/blocks';
import { who } from '@/lib/coach/who';
import { confirmAction } from '@/lib/confirmation';

const list = (items: string[]) => new Intl.ListFormat('es', { type: 'conjunction' }).format(items);

/** «la semana del 28 dic 2026 y la plantilla «Fuerza» (3 semanas)» */
function outdatedText({ weeks, programs }: OutdatedLoads): string {
  const dates = list(weeks.map((week) => formatShortDate(week)));
  return list([
    ...(weeks.length === 1 ? [`la semana del ${dates}`] : []),
    ...(weeks.length > 1 ? [`${weeks.length} semanas (${dates})`] : []),
    ...programs.map(
      ({ name, weeks: left }) =>
        `la plantilla «${name}» (${left.length} ${left.length === 1 ? 'semana' : 'semanas'})`,
    ),
  ]);
}

/** Asks before giving the athlete the kilos of the current training max, naming what changes. */
export function useRecalculate(linkId: string) {
  const cache = useQueryClient();
  const refresh = useRefreshLoads(linkId);
  return async (changes: string[] = []) => {
    try {
      const outdated = await cache.fetchQuery({ ...outdatedLoadsQuery(linkId), staleTime: 0 });
      const count = outdated.weeks.length + outdated.programs.length;
      if (!count) return;
      const what = outdatedText(outdated);
      const asked = await confirmAction({
        title: 'Recalcular los kilos',
        description: `${what[0].toUpperCase()}${what.slice(1)} ${count === 1 ? 'lleva' : 'llevan'} los kilos de un TM anterior.${changes.length ? ` ${changes.join('. ')}.` : ''} Tu ${who.one} verá las cargas nuevas de hoy en adelante; lo que ya ha entrenado no cambia.`,
        confirmLabel: 'Recalcular kilos',
        destructive: false,
      });
      if (!asked) return;
      await refresh.mutateAsync(undefined);
      toast.success('Kilos recalculados');
    } catch (cause) {
      toast.error(apiErrorMessage(cause, 'No se pudieron recalcular los kilos'));
    }
  };
}

/** Beside weeks the athlete has with the kilos of an earlier training max, and the way to change them. */
export function OutdatedLoadsNotice({
  linkId,
  weeks,
  canEdit,
}: {
  linkId: string;
  weeks: string[];
  canEdit: boolean;
}) {
  const { data } = useQuery(outdatedLoadsQuery(linkId));
  const recalculate = useRecalculate(linkId);
  const old = [...(data?.weeks ?? []), ...(data?.programs ?? []).flatMap((p) => p.weeks)];
  if (!weeks.some((week) => old.includes(week))) return null;
  return (
    <p className="week-linked" role="status">
      {weeks.length === 1 ? 'Sus kilos salen' : 'Hay kilos que salen'} de un TM anterior.{' '}
      {canEdit && (
        <button type="button" className="block-link" onClick={() => void recalculate()}>
          Recalcular
        </button>
      )}
    </p>
  );
}
