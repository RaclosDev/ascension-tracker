import toast from 'react-hot-toast';
import { apiErrorMessage } from '@/lib/coach/api';
import { usePowerProfile, useSavePowerProfile } from '@/lib/coach/powerlifting';
import { useShowsStrength } from '@/lib/coach/terms';
import { isUnavailable } from '@/lib/workout/api';
import { QueryErrorNotice } from '@/components/QueryErrorNotice';

export function PowerliftingToggle({ linkId, canEdit }: { linkId: string; canEdit: boolean }) {
  const profile = usePowerProfile(linkId);
  const save = useSavePowerProfile(linkId);
  const strength = useShowsStrength();
  // A nutrition or weight-loss coach does not see it, unless it is already on for this athlete.
  if (!strength && profile.data?.profile.enabled !== true) return null;
  return (
    <section className="card">
      <h2>Especialidad</h2>
      {!profile.isError && isUnavailable(profile) ? (
        <QueryErrorNotice retry={() => void profile.refetch()} pending />
      ) : profile.isPending ? (
        <p role="status" className="state-loading">
          Cargando especialidad…
        </p>
      ) : profile.isError ? (
        <p role="alert">
          No se pudo cargar la especialidad.{' '}
          <button type="button" onClick={() => void profile.refetch()}>
            Reintentar
          </button>
        </p>
      ) : (
        <label className="switch-row">
          <input
            type="checkbox"
            className="switch"
            checked={profile.data.profile.enabled}
            disabled={!canEdit || save.isPending}
            onChange={(e) =>
              save.mutate(
                {
                  ...profile.data,
                  profile: { ...profile.data.profile, enabled: e.target.checked },
                },
                {
                  onError: (error) =>
                    toast.error(apiErrorMessage(error, 'No se pudo guardar la especialidad')),
                },
              )
            }
          />
          Herramientas de powerlifting
        </label>
      )}
    </section>
  );
}
