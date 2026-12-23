import { useCoachClients } from './api';
import { useProfessionalSettings, type ProfessionalSettings } from './professionalSettings';

import { setClientTerm, who, type ClientTerm } from './who';

export type { ClientTerm };
export type Specialty = NonNullable<ProfessionalSettings['specialty']>;

/** How the coach calls the people they train («atleta» until they choose). */
export function useClientTerm(enabled = true) {
  setClientTerm(useProfessionalSettings(enabled).data?.clientTerm);
  return { one: who.one, many: who.many, One: who.One, Many: who.Many };
}

/** Weeks of training to deliver mean nothing to a coach who only does nutrition: until they train someone. */
export function useShowsTraining() {
  const nutrition = useProfessionalSettings().data?.specialty === 'NUTRITION';
  const clients = useCoachClients(nutrition).data;
  return (
    !nutrition ||
    (Array.isArray(clients) &&
      clients.some((link) => link.permissions?.training && link.setup?.services.training))
  );
}

/** Strength tools only for coaches who do strength, or who have not said what they do. */
export function useShowsStrength() {
  const specialty = useProfessionalSettings().data?.specialty;
  return specialty !== 'NUTRITION' && specialty !== 'WEIGHT_LOSS';
}

export const SPECIALTIES: {
  value: Specialty;
  label: string;
  services: ProfessionalSettings['services'];
}[] = [
  {
    value: 'STRENGTH',
    label: 'Fuerza y powerlifting',
    services: { training: true, nutrition: false, progress: true },
  },
  {
    value: 'NUTRITION',
    label: 'Nutrición',
    services: { training: false, nutrition: true, progress: true },
  },
  {
    value: 'WEIGHT_LOSS',
    label: 'Pérdida de peso',
    services: { training: true, nutrition: true, progress: true },
  },
  {
    value: 'GENERAL',
    label: 'De todo un poco',
    services: { training: true, nutrition: true, progress: true },
  },
];
