import { normalizeString } from './format';

/**
 * Hevy's names, English and Spanish, for exercises of the catalogue. Only where it is surely the same
 * movement with the same equipment: a wrong match would mix two histories.
 */
const HEVY_NAMES: Record<string, string> = {
  // Pecho
  'base-pecho-press-de-pecho-plano-barra': 'bench press (barbell)|press de banca (barra)',
  'base-pecho-press-de-pecho-plano-mancuernas': 'bench press (dumbbell)|press de banca (mancuerna)',
  'base-pecho-press-de-pecho-plano-multipower':
    'bench press (smith machine)|press de banca (maquina smith)',
  'base-pecho-press-de-pecho-plano-maquina': 'chest press (machine)|press de pecho (maquina)',
  'base-pecho-press-inclinado-barra':
    'incline bench press (barbell)|press de banca inclinado (barra)|press inclinado (barra)',
  'base-pecho-press-inclinado-mancuernas':
    'incline bench press (dumbbell)|press de banca inclinado (mancuerna)|press inclinado (mancuerna)',
  'base-pecho-press-inclinado-multipower':
    'incline bench press (smith machine)|press de banca inclinado (maquina smith)',
  'base-pecho-press-inclinado-maquina': 'incline chest press (machine)',
  'base-pecho-press-declinado-barra':
    'decline bench press (barbell)|press de banca declinado (barra)',
  'base-pecho-press-declinado-mancuernas':
    'decline bench press (dumbbell)|press de banca declinado (mancuerna)',
  'base-pecho-aperturas-mancuernas':
    'chest fly (dumbbell)|aperturas (mancuerna)|aperturas de pecho (mancuerna)',
  'base-pecho-aperturas-inclinadas-mancuernas': 'incline chest fly (dumbbell)',
  'base-pecho-cruces-en-polea-polea': 'cable fly crossovers|cruces en polea',
  'base-pecho-pec-deck-maquina':
    'butterfly (pec deck)|chest fly (machine)|aperturas de pecho (maquina)',
  'base-pecho-flexiones-peso-corporal': 'push up|flexion|flexiones',
  'base-pecho-fondos-en-paralelas-peso-corporal': 'chest dip|fondos de pecho',
  'base-pecho-pullover-mancuernas': 'pullover (dumbbell)|pullover (mancuerna)',
  'base-pecho-floor-press-barra': 'floor press (barbell)',
  'base-pecho-floor-press-mancuernas': 'floor press (dumbbell)',
  'ex-0030': 'bench press - close grip (barbell)',
  // Espalda
  'base-dorsales-dominadas-peso-corporal': 'pull up|dominada|dominadas',
  'base-dorsales-dominadas-asistidas-maquina': 'pull up (assisted)|dominada (asistida)',
  'ex-1326': 'chin up',
  'base-dorsales-jalon-al-pecho-polea': 'lat pulldown (cable)|jalon al pecho (cable)',
  'base-dorsales-pulldown-brazo-recto-polea': 'straight arm lat pulldown (cable)',
  'base-espalda_alta-remo-con-barra-barra':
    'bent over row (barbell)|remo inclinado (barra)|remo con barra',
  'base-dorsales-remo-con-mancuerna-mancuernas': 'dumbbell row|remo con mancuerna',
  'base-espalda_alta-remo-pendlay-barra': 'pendlay row (barbell)|remo pendlay (barra)',
  'base-espalda_alta-remo-t-barra': 't bar row',
  'base-espalda_alta-remo-en-polea-polea':
    'seated cable row - v grip (cable)|seated cable row - bar grip|seated cable row - bar wide grip',
  'base-espalda_alta-remo-en-maquina-maquina': 'seated row (machine)|remo sentado (maquina)',
  'ex-0489': 'back extension (hyperextension)',
  'ex-0573': 'back extension (machine)',
  // Hombros
  'ex-1456': 'overhead press (barbell)|press militar (barra)',
  'base-hombros-press-militar-barra':
    'seated overhead press (barbell)|press militar sentado (barra)',
  'base-hombros-press-de-hombros-mancuernas':
    'shoulder press (dumbbell)|press de hombros (mancuerna)',
  'base-hombros-press-de-hombros-maquina':
    'seated shoulder press (machine)|press de hombros sentado (maquina)|press de hombros (maquina)',
  'base-hombros-press-arnold-mancuernas': 'arnold press (dumbbell)|press arnold (mancuerna)',
  'base-hombros-elevaciones-laterales-mancuernas':
    'lateral raise (dumbbell)|elevacion lateral (mancuerna)|elevaciones laterales (mancuerna)',
  'base-hombros-elevaciones-laterales-polea':
    'lateral raise (cable)|elevacion lateral (cable)|elevaciones laterales (cable)',
  'base-hombros-elevaciones-laterales-maquina':
    'lateral raise (machine)|elevacion lateral (maquina)|elevaciones laterales (maquina)',
  'base-hombros-elevaciones-frontales-mancuernas':
    'front raise (dumbbell)|elevacion frontal (mancuerna)|elevaciones frontales (mancuerna)',
  'base-hombros-elevaciones-frontales-polea': 'front raise (cable)|elevacion frontal (cable)',
  'base-hombros-pajaros-deltoides-posterior-mancuernas':
    'rear delt reverse fly (dumbbell)|pajaros (mancuerna)',
  'base-hombros-pajaros-en-polea-polea': 'rear delt reverse fly (cable)|pajaros (cable)',
  'ex-0602': 'rear delt reverse fly (machine)|pajaros (maquina)',
  'ex-0233': 'face pull',
  'base-hombros-remo-al-cuello-barra': 'upright row (barbell)',
  'base-hombros-remo-al-cuello-polea': 'upright row (cable)',
  'base-trapecios-encogimientos-shrugs-barra':
    'shrug (barbell)|encogimiento de hombros (barra)|encogimientos (barra)',
  'base-trapecios-encogimientos-shrugs-mancuernas':
    'shrug (dumbbell)|encogimiento de hombros (mancuerna)|encogimientos (mancuerna)',
  // Pierna
  'base-cuadriceps-sentadilla-libre-barra': 'squat (barbell)|sentadilla (barra)',
  'base-cuadriceps-sentadilla-frontal-barra':
    'front squat (barbell)|front squat|sentadilla frontal (barra)|sentadilla frontal',
  'base-cuadriceps-sentadilla-multipower': 'squat (smith machine)|sentadilla (maquina smith)',
  'base-cuadriceps-sentadilla-mancuernas': 'squat (dumbbell)|sentadilla (mancuerna)',
  'base-cuadriceps-sentadilla-sin-peso': 'squat (bodyweight)|sentadilla (peso corporal)',
  'base-cuadriceps-sentadilla-hack-maquina':
    'hack squat (machine)|hack squat|sentadilla hack (maquina)',
  'base-cuadriceps-sentadilla-copa-goblet-mancuernas': 'goblet squat|sentadilla goblet',
  'base-cuadriceps-prensa-de-piernas-maquina': 'leg press (machine)|prensa de piernas (maquina)',
  'base-cuadriceps-zancadas-mancuernas': 'lunge (dumbbell)|zancada (mancuerna)',
  'base-cuadriceps-zancadas-barra': 'lunge (barbell)|zancada (barra)',
  'base-cuadriceps-extensiones-de-cuadriceps-maquina':
    'leg extension (machine)|extension de pierna (maquina)|extension de piernas (maquina)',
  'base-lumbares-peso-muerto-tradicional-barra': 'deadlift (barbell)|peso muerto (barra)',
  'ex-0117': 'sumo deadlift|sumo deadlift (barbell)|peso muerto sumo',
  'ex-0074': 'rack pull',
  'base-femorales-peso-muerto-rumano-barra':
    'romanian deadlift (barbell)|peso muerto rumano (barra)',
  'base-femorales-peso-muerto-rumano-mancuernas':
    'romanian deadlift (dumbbell)|peso muerto rumano (mancuerna)',
  'base-lumbares-buenos-dias-barra': 'good morning (barbell)',
  'base-femorales-curl-femoral-tumbado-maquina':
    'lying leg curl (machine)|curl de pierna tumbado (maquina)',
  'base-femorales-curl-femoral-sentado-maquina':
    'seated leg curl (machine)|curl de pierna sentado (maquina)',
  'base-gemelos-elevacion-de-gemelos-de-pie-maquina':
    'standing calf raise (machine)|elevacion de gemelos de pie (maquina)',
  'base-gemelos-elevacion-de-gemelos-sentado-maquina':
    'seated calf raise|elevacion de gemelos sentado',
  'base-gemelos-elevacion-gemelos-prensa': 'calf press (machine)',
  'ex-1409': 'hip thrust (barbell)|hip thrust (barra)|empuje de cadera (barra)',
  'base-gluteos-hip-thrust-maquina': 'hip thrust (machine)|hip thrust (maquina)',
  'ex-0756': 'hip thrust (smith machine)|hip thrust (maquina smith)',
  'ex-3013': 'glute bridge|puente de gluteos',
  'base-gluteos-pull-through-polea': 'cable pull through',
  'base-piernas-abductores-maquina': 'hip abduction (machine)|abduccion de cadera (maquina)',
  'base-piernas-aductores-maquina': 'hip adduction (machine)|aduccion de cadera (maquina)',
  'ex-0549': 'kettlebell swing',
  // Brazos
  'base-biceps-curl-de-biceps-barra': 'bicep curl (barbell)|curl de biceps (barra)',
  'base-biceps-curl-de-biceps-mancuernas': 'bicep curl (dumbbell)|curl de biceps (mancuerna)',
  'base-biceps-curl-de-biceps-polea': 'bicep curl (cable)|curl de biceps (cable)',
  'base-biceps-curl-biceps-maquina': 'bicep curl (machine)|curl de biceps (maquina)',
  'ex-0447': 'ez bar biceps curl|curl de biceps con barra ez',
  'base-biceps-curl-martillo-mancuernas': 'hammer curl (dumbbell)|curl martillo (mancuerna)',
  'base-biceps-curl-martillo-polea': 'hammer curl (cable)|curl martillo (cable)',
  'base-biceps-curl-predicador-barra':
    'preacher curl (barbell)|curl predicador (barra)|curl de predicador (barra)',
  'base-biceps-curl-predicador-maquina': 'preacher curl (machine)|curl predicador (maquina)',
  'ex-0372': 'preacher curl (dumbbell)|curl predicador (mancuerna)',
  'ex-0318': 'seated incline curl (dumbbell)',
  'base-biceps-curl-concentrado-mancuernas': 'concentration curl|curl concentrado',
  'base-triceps-extension-de-triceps-polea': 'triceps pushdown',
  'base-triceps-extension-polea': 'triceps rope pushdown',
  'base-triceps-extension-tras-nuca-polea': 'overhead triceps extension (cable)',
  'base-triceps-press-frances-barra': 'skullcrusher (barbell)|press frances (barra)',
  'base-triceps-press-frances-mancuernas': 'skullcrusher (dumbbell)|press frances (mancuerna)',
  'base-triceps-fondos-de-triceps-peso-corporal': 'triceps dip|fondos de triceps',
  'base-triceps-patada-de-triceps-mancuernas': 'triceps kickback (dumbbell)',
  // Abdomen
  'base-abdominales-crunch-abdominal-peso-corporal': 'crunch',
  'base-abdominales-elevacion-de-piernas-colgado-peso-corporal': 'hanging leg raise',
  'base-abdominales-elevacion-de-piernas-tumbado-peso-corporal': 'lying leg raise',
  'base-abdominales-rueda-abdominal-peso-corporal': 'ab wheel|rueda abdominal',
  'base-abdominales-plancha-peso-corporal': 'plank|plancha',
  'ex-3544': 'side plank|plancha lateral',
  'ex-0687': 'russian twist (bodyweight)',
  'base-abdominales-toes-to-bar': 'toes to bar',
  // Cardio
  'ex-0685': 'running|correr|carrera',
  'base-cardio-correr-en-cinta': 'treadmill|cinta de correr',
  'ex-2141': 'elliptical trainer|eliptica',
  'base-cardio-remo-ergometro': 'rowing machine|maquina de remo',
  'base-cardio-natacion': 'swimming|natacion',
  'ex-2612': 'jump rope|saltar a la comba',
};

const key = (name: string) =>
  normalizeString(name)
    .trim()
    .replace(/\s+/g, ' ')
    .replace('(mancuernas)', '(mancuerna)')
    .replace('(polea)', '(cable)');

const ID_BY_NAME = new Map(
  Object.entries(HEVY_NAMES).flatMap(([id, names]) =>
    names.split('|').map((name) => [name, id] as const),
  ),
);

export const catalogIdOfHevy = (name: string): string | undefined => ID_BY_NAME.get(key(name));
export const HEVY_CATALOG_IDS = Object.keys(HEVY_NAMES);
