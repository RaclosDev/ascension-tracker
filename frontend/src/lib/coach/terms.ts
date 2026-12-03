import { useProfessionalSettings, type ProfessionalSettings } from './professionalSettings';

const WORDS = {
  ATLETA: ['atleta', 'atletas'],
  CLIENTE: ['cliente', 'clientes'],
  PACIENTE: ['paciente', 'pacientes'],
} as const;

export type ClientTerm = keyof typeof WORDS;
export type Specialty = NonNullable<ProfessionalSettings['specialty']>;

const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

/** How the coach calls the people they train («atleta» until they choose). */
function termWords(term: ClientTerm | null | undefined) {
  const [one, many] = WORDS[term ?? 'ATLETA'];
  return { one, many, One: capital(one), Many: capital(many) };
}

export function useClientTerm(enabled = true) {
  return termWords(useProfessionalSettings(enabled).data?.clientTerm);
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
