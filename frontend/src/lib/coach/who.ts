/**
 * How the coach calls the people they train, for any text of the panel. The layout sets it from
 * the coach's settings on each render; until then, and for every test, it is «atleta».
 */
const WORDS = {
  ATLETA: ['atleta', 'atletas'],
  CLIENTE: ['cliente', 'clientes'],
  PACIENTE: ['paciente', 'pacientes'],
} as const;
export type ClientTerm = keyof typeof WORDS;

let current: ClientTerm = 'ATLETA';
const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

export function setClientTerm(term: ClientTerm | null | undefined) {
  current = term ?? 'ATLETA';
}

export const who = {
  get one() {
    return WORDS[current][0];
  },
  get many() {
    return WORDS[current][1];
  },
  get One() {
    return capital(WORDS[current][0]);
  },
  get Many() {
    return capital(WORDS[current][1]);
  },
};
