import { isAndroidApp } from '../../../lib/android/app';

export interface CoachTourStep {
  id: string;
  chapter: string;
  title: string;
  body: string;
  /** What to look at, one line each. */
  points?: string[];
  /** What the coach has to do on the screen; only steps with a task wait for it. */
  task?: string;
  /** Where the step starts: the frame is taken there unless it already is. */
  path?: string;
  /** When the step may start from more than one address (extra query, another tab). */
  at?: (path: string) => boolean;
  /** What the step points at. Without one the card sits in the middle. */
  target?: string;
  /** More to leave uncovered and usable around the target: a menu it opens, its panel. */
  room?: string[];
  /** What the card must not sit on, because the step talks about it. */
  keep?: string[];
  /** Air around the target, in pixels. */
  pad?: number;
  /** Clicks that put the example account where the step starts, for whoever jumps here. */
  prepare?: { click: string; until: string; drawn?: (width: number) => boolean }[];
  /** The task is done once this is on screen… */
  until?: string;
  /** …or once the app is at an address like this… */
  untilPath?: RegExp;
  /** …or once this reading of the screen changes. */
  watch?: (doc: Document) => string;
  /** Text «Hazlo por mí» types into the target, instead of clicking it. */
  fill?: string;
  /** What «Hazlo por mí» clicks, when it is not the target itself. */
  auto?: string;
  /** The window widths where what it points at is drawn: at any other the guide goes without it. */
  drawn?: (width: number) => boolean;
  /** What changes where the menu is a bar at the bottom. */
  mobile?: StepVariant;
  /** What changes where the athletes are cards instead of a table. */
  cards?: StepVariant;
}
type StepVariant = Partial<
  Pick<CoachTourStep, 'title' | 'body' | 'points' | 'task' | 'target' | 'room'>
>;

// The widths where the coach's screens change shape, as their styles have them.
const sideMenu = (width: number) => width > 768;
const sideRail = (width: number) => width >= 1024;
const weekGrid = (width: number) => width >= 900;
const fileButton = (width: number) => width < 720 || width >= 1024;
const setHistory = (width: number) => width >= 1100;
// Next to the rail the columns are too tight for it until there is more room.
const addInGrid = (width: number) => weekGrid(width) && (width < 1024 || width >= 1100);

const LUCIA = '/entrenador/atletas/tour-lucia';
const section = (name: string) => `${LUCIA}?seccion=${name}`;
/** Lucía's page on a section, whatever else the address carries. */
const onLucia =
  (name: string, vista: string | null = null) =>
  (path: string) => {
    const url = new URL(path, 'http://tour.invalid');
    return (
      url.pathname === LUCIA &&
      (url.searchParams.get('seccion') ?? 'semana') === name &&
      (name !== 'semana' || url.searchParams.get('vista') === vista)
    );
  };
const onPage = (pathname: string) => (path: string) =>
  new URL(path, 'http://tour.invalid').pathname === pathname;
const count = (selector: string) => (doc: Document) =>
  String(doc.querySelectorAll(selector).length);
const valueOf = (selector: string) => (doc: Document) =>
  doc.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)?.value ?? '';

const WEEK = section('semana');
const EDITOR = { path: WEEK, at: onLucia('semana') };
const DIALOG = '[role="dialog"], [role="alertdialog"]';
const NO_DIALOG = 'body:not(:has([role="dialog"], [role="alertdialog"]))';
const PRESCRIPTION = '[data-tour="exercise-prescription"]';
const KILOS = `${PRESCRIPTION} input[aria-label^="Carga de la serie 1"]`;
const WEDNESDAY = '.wg-day:nth-child(3)';

// What each step of the week needs in place when someone lands on it from the index.
const copied = {
  click: '[data-tour="copy-all"]',
  // On a phone the week has no grid: that there is something to publish is what tells.
  until: `.wg-line, .week-published, [data-tour="week-publish"] button:not(:disabled), ${DIALOG}, [aria-label="Vista previa del bloque"]`,
};
const editing = {
  click: '[data-tour="student-preview"][aria-pressed="true"]',
  until: '[data-tour="student-preview"][aria-pressed="false"]',
};
const noPanel = {
  click: '[data-week-panel][aria-pressed="true"]',
  until: '.week-quick:not(:has([aria-pressed="true"]))',
};
const dayOpen = { click: '.wg-day:first-child .wg-line', until: PRESCRIPTION };
const notesOpen = {
  click: '[data-week-panel="notes"][aria-pressed="false"]',
  until: '[data-tour="week-comment"]',
};
const inviting = { click: '[data-tour="invite-client"]', until: '[role="dialog"]' };
const noFilter = {
  click: '.roster-tile[aria-pressed="true"]',
  until: 'body:not(:has(.roster-tile[aria-pressed="true"]))',
};

export const COACH_TOUR_STEPS: CoachTourStep[] = [
  // ───────────────────────── Empezamos ─────────────────────────
  {
    id: 'welcome',
    chapter: 'Empezamos',
    title: 'Vas a manejar la app de verdad',
    body: 'Esto no es un vídeo: detrás tienes la aplicación real con una cuenta de ejemplo con ocho atletas. Cuando la guía te pida algo, lo haces tú en la pantalla, y lo que hagas aquí no toca tu cuenta.',
    points: [
      'Lo resaltado es lo único que se puede pulsar en cada paso; el resto queda atenuado para que no te pierdas.',
      'Si la tarjeta te tapa algo, arrástrala por la parte de arriba.',
      'Con «Hazlo por mí» la guía hace el paso, y el icono de lista te lleva a cualquier capítulo.',
    ],
    path: '/entrenador',
  },
  {
    id: 'home',
    chapter: 'Empezamos',
    title: 'Inicio: qué vence esta semana',
    body: 'Es lo primero que ves al entrar. Cada columna es una lista de trabajo pendiente, y cada fila te lleva directo al sitio donde se resuelve.',
    points: [
      'Semanas por entregar: a quién le falta la semana que viene, y si está sin preparar o en borrador.',
      'Por vigilar: quién se ha salido del plan la última semana completa y por qué. Arriba, lo más urgente.',
      'Seguimientos: los que te han enviado y esperan tu respuesta.',
    ],
    path: '/entrenador',
    target: '.coach-home-columns',
  },
  {
    id: 'home-review',
    chapter: 'Empezamos',
    title: 'La revisión de la semana, de un vistazo',
    body: 'Esta franja resume a toda tu cartera: cuántos atletas están en rojo y cuántos conviene vigilar. Al pulsarla abres la lista de atletas en vista de semana, con el detalle de cada uno.',
    path: '/entrenador',
    target: '.coach-home-review',
  },
  {
    id: 'go-clients',
    chapter: 'Empezamos',
    title: 'El menú lateral',
    body: 'Está siempre a la izquierda y tiene cinco secciones: Inicio, Atletas, Seguimientos, Biblioteca y Ajustes.',
    task: 'Pulsa «Atletas».',
    path: '/entrenador',
    mobile: {
      title: 'El menú, abajo',
      body: 'En el móvil el menú es la barra de abajo: Inicio, Atletas y Seguimientos, y en «Más» lo demás.',
      task: 'Pulsa «Atletas» en la barra de abajo.',
    },
    target: '[data-tour-nav="/entrenador/atletas"]',
    untilPath: /^\/entrenador\/atletas(\?|$)/,
  },

  // ───────────────────────── Tus atletas ─────────────────────────
  {
    id: 'roster-tiles',
    chapter: 'Tus atletas',
    title: 'Cuatro contadores que también filtran',
    body: 'Por responder, semanas por preparar, con alertas y esperando al atleta. Cada número es un filtro: lo pulsas y la lista se queda solo con esos atletas.',
    task: 'Pulsa «Por responder» para ver quién espera tu respuesta.',
    path: '/entrenador/atletas',
    at: onPage('/entrenador/atletas'),
    prepare: [noFilter],
    target: '.roster-tile',
    keep: ['.coach-roster-table'],
    until: '.roster-tile[aria-pressed="true"]',
  },
  {
    id: 'roster-clear',
    chapter: 'Tus atletas',
    title: 'Quita el filtro igual que lo pusiste',
    body: 'La lista ahora enseña solo a Lucía y a Nuria, que tienen un seguimiento sin responder. El contador activo cambia su texto para recordarte que estás viendo una parte.',
    task: 'Vuelve a pulsar el mismo contador para ver a todos.',
    path: '/entrenador/atletas',
    at: onPage('/entrenador/atletas'),
    prepare: [{ click: '.roster-tile', until: '.roster-tile[aria-pressed="true"]' }],
    target: '.roster-tile[aria-pressed="true"]',
    keep: ['.coach-roster-table'],
    watch: count('.roster-tile[aria-pressed="true"]'),
  },
  {
    id: 'roster-table',
    chapter: 'Tus atletas',
    title: 'Una fila por atleta, ordenada por prioridad',
    body: 'Arriba queda siempre quien más te necesita. Puedes buscar por nombre, cambiar el orden y pulsar cualquier cabecera para ordenar por esa columna.',
    points: [
      'Semana siguiente: sin preparar, en borrador o ya publicada.',
      'Último registro: hace cuánto apuntó algo. Pulsarlo abre su registro diario.',
      'Peso · 3 sem.: cuánto ha cambiado su peso en las últimas tres semanas.',
      'Siguiente paso: lo más urgente con ese atleta, ya convertido en botón.',
    ],
    path: '/entrenador/atletas',
    at: onPage('/entrenador/atletas'),
    prepare: [noFilter],
    target: '.coach-roster-table',
    cards: {
      title: 'Tus atletas, por prioridad',
      body: 'Arriba queda siempre quien más te necesita. Puedes buscar por nombre, filtrar y cambiar el orden.',
      points: [
        'Pulsar un atleta abre su ficha.',
        'Debajo de su nombre, cuándo apuntó algo por última vez y cómo está su semana siguiente.',
        'El botón es lo más urgente con ese atleta.',
      ],
      target: '.coach-roster-cards li',
    },
  },
  {
    id: 'invite-open',
    chapter: 'Tus atletas',
    title: 'Dar de alta a un atleta',
    body: 'No creas tú la cuenta del atleta: le mandas un enlace y él entra con la suya. Así sus datos son suyos y decide qué te deja ver.',
    task: 'Pulsa «Invitar atleta».',
    path: '/entrenador/atletas',
    at: onPage('/entrenador/atletas'),
    target: '[data-tour="invite-client"]',
    until: '[role="dialog"]',
  },
  {
    id: 'invite-name',
    chapter: 'Tus atletas',
    title: 'Ponle nombre a la invitación',
    body: 'El nombre es opcional, pero te sirve para reconocer la invitación mientras está pendiente y saluda al atleta cuando abre el enlace.',
    task: 'Escribe un nombre, por ejemplo «Ana López».',
    path: '/entrenador/atletas',
    at: onPage('/entrenador/atletas'),
    prepare: [inviting],
    target: 'input[placeholder="Ej.: Ana López"]',
    fill: 'Ana López',
    watch: valueOf('input[placeholder="Ej.: Ana López"]'),
  },
  {
    id: 'invite-services',
    chapter: 'Tus atletas',
    title: 'Qué vas a trabajar con él',
    body: 'Lo que marques aquí decide qué pestañas tendrá su ficha y qué permisos se le piden. Viene relleno con lo que tengas en Ajustes › Incorporaciones.',
    points: [
      'Servicios: entrenamiento, nutrición y seguimiento corporal, por separado.',
      'Kcal, peso objetivo y pasos: lo que hayáis acordado; después se compara contra eso.',
      'Día de seguimiento: cuándo le toca enviarte su semana.',
      '«Más opciones» guarda su objetivo, su material y los permisos uno a uno.',
    ],
    path: '/entrenador/atletas',
    at: onPage('/entrenador/atletas'),
    prepare: [inviting],
    target: '[role="dialog"]',
    pad: 0,
  },
  {
    id: 'invite-create',
    chapter: 'Tus atletas',
    title: 'Crea el enlace',
    body: 'Con esto ya basta. El resto de campos los puede rellenar el propio atleta cuando se registre.',
    task: 'Pulsa «Crear enlace de invitación».',
    path: '/entrenador/atletas',
    at: onPage('/entrenador/atletas'),
    prepare: [inviting],
    target: '[role="dialog"] button[type="submit"]',
    until: 'input[aria-label="Enlace de invitación"]',
  },
  {
    id: 'invite-link',
    chapter: 'Tus atletas',
    title: 'Este enlace es lo que le envías',
    body: 'Lo copias y se lo pasas por WhatsApp o correo. Al abrirlo, el atleta ve quién le invita y qué le pides, acepta los permisos que quiera y aparece en tu lista. Mientras tanto la invitación queda en «pendientes», donde puedes renovarla o revocarla.',
    path: '/entrenador/atletas',
    at: onPage('/entrenador/atletas'),
    prepare: [
      inviting,
      {
        click: '[role="dialog"] button[type="submit"]',
        until: 'input[aria-label="Enlace de invitación"]',
      },
    ],
    target: '[role="dialog"]',
    pad: 0,
  },
  {
    id: 'invite-close',
    chapter: 'Tus atletas',
    title: 'Cierra la invitación',
    body: 'En la demo el enlace no lleva a ningún sitio. Seguimos con una atleta que ya está dada de alta.',
    task: 'Pulsa la X para cerrar la ventana.',
    path: '/entrenador/atletas',
    at: onPage('/entrenador/atletas'),
    prepare: [inviting],
    target: '[role="dialog"] .close-btn',
    until: NO_DIALOG,
  },
  {
    id: 'open-client',
    chapter: 'Tus atletas',
    title: 'Entra en la ficha de Lucía',
    body: 'Lucía Vega prepara powerlifting: entrena tres días, comparte su peso y su comida, y esta semana te ha enviado un seguimiento que aún no has respondido.',
    task: 'Pulsa su nombre.',
    path: '/entrenador/atletas',
    at: onPage('/entrenador/atletas'),
    prepare: [noFilter],
    target: 'a.coach-row-link[href*="tour-lucia"]',
    cards: { target: 'a.coach-card-link[href*="tour-lucia"]' },
    pad: 10,
    untilPath: /^\/entrenador\/atletas\/tour-lucia/,
  },

  // ───────────────────────── La ficha del atleta ─────────────────────────
  {
    id: 'athlete-menu',
    chapter: 'La ficha del atleta',
    title: 'Todo lo de un atleta, en su menú',
    body: 'Cada atleta tiene su propio menú, agrupado por lo que haces con él. Solo salen los grupos de los servicios que habéis acordado y que te ha dado permiso para ver.',
    points: [
      'Entrenamiento: planificar la semana, sus plantillas, powerlifting y los entrenos que ha hecho.',
      'Nutrición: lo que come cada día y la pauta que le pones.',
      'Progreso: peso, pasos y calorías semana a semana, y sus métricas.',
      'Seguimientos y Ajustes del atleta, abajo del todo.',
    ],
    path: WEEK,
    at: onLucia('semana'),
    target: '.athlete-tabs',
  },
  {
    id: 'athlete-file',
    chapter: 'La ficha del atleta',
    title: 'La ficha rápida',
    drawn: fileButton,
    body: 'Junto a su nombre tienes un botón para escribirle y otro, «Ficha», con lo que conviene recordar antes de tocarle nada.',
    task: 'Pulsa «Ficha» para abrirla.',
    path: WEEK,
    at: onLucia('semana'),
    prepare: [
      {
        click: '.athlete-file-toggle[aria-expanded="true"]',
        until: '.athlete-file-toggle[aria-expanded="false"]',
      },
    ],
    target: '.athlete-file-toggle',
    until: '.athlete-file-toggle[aria-expanded="true"]',
  },
  {
    id: 'athlete-file-info',
    chapter: 'La ficha del atleta',
    title: 'Objetivo, material y tu nota fijada',
    body: 'Aquí está lo que acordasteis: su objetivo y el material que tiene, y cuándo le toca el próximo seguimiento. La nota fijada es solo tuya y te acompaña en todas las pantallas del atleta: una lesión, una preferencia, algo que no quieres olvidar.',
    path: WEEK,
    at: onLucia('semana'),
    prepare: [
      {
        click: '.athlete-file-toggle[aria-expanded="false"]',
        until: '.athlete-file-toggle[aria-expanded="true"]',
        drawn: fileButton,
      },
    ],
    target: '.athlete-context-wrap',
  },

  // ───────────────────────── Planificar la semana ─────────────────────────
  {
    id: 'review-open',
    chapter: 'Planificar la semana',
    title: 'Antes de planificar, mira lo que hizo',
    body: 'Planificación tiene tres vistas: Semana para preparar la siguiente, Bloque para ver varias semanas juntas y «Revisar lo hecho» para leer la que acaba.',
    task: 'Pulsa «Revisar lo hecho».',
    path: WEEK,
    at: onLucia('semana'),
    // A floating file would cover the toolbar the next steps ask to press.
    prepare: [
      {
        // On a phone the same button that opened it closes it.
        click:
          '.athlete-file:not([data-docked]) .athlete-file-close, .athlete-file-toggle[aria-expanded="true"]',
        until: '.athlete-file-toggle[aria-expanded="false"]',
        drawn: fileButton,
      },
    ],
    target: '.week-toolbar .segmented-option[data-value="review"]',
    until: '[data-tour="week-review"]',
  },
  {
    id: 'review',
    chapter: 'Planificar la semana',
    title: 'Lo pautado frente a lo registrado',
    body: 'A la izquierda, cada sesión que le pusiste con su estado: hecha, hecha con cambios, parcial, pendiente o no registrada. A la derecha, cómo se ha sentido: energía, sueño, cumplimiento y lo que te cuenta en el seguimiento.',
    points: [
      'Pulsa una sesión hecha para compararla serie a serie con lo que pautaste.',
      'La tira de días de arriba abre un día concreto.',
      'Con las flechas del calendario revisas semanas anteriores.',
    ],
    path: `${WEEK}&vista=revision`,
    at: onLucia('semana', 'revision'),
    target: '[data-tour="week-review"]',
  },
  {
    id: 'prepare-open',
    chapter: 'Planificar la semana',
    title: 'Ahora, a preparar la siguiente',
    body: 'Lucía llega cansada y ha dormido poco. Con eso en la cabeza, vamos a prepararle la semana que viene.',
    task: 'Pulsa «Semana».',
    path: `${WEEK}&vista=revision`,
    at: onLucia('semana', 'revision'),
    target: '.week-toolbar .segmented-option[data-value="prepare"]',
    until: '.week-editor',
  },
  {
    id: 'copy',
    chapter: 'Planificar la semana',
    title: 'Nunca empiezas de cero',
    body: 'La semana que viene está sin preparar. Lo normal no es escribirla entera, sino partir de la anterior y cambiar solo lo que toque. Debajo ya ves las sesiones de esta semana, listas para copiar una a una si prefieres.',
    task: 'Pulsa «Copiar entera».',
    ...EDITOR,
    target: '[data-tour="copy-all"]',
    keep: ['.week-pick'],
    until: `.wg-line, ${PRESCRIPTION}`,
  },
  {
    id: 'grid',
    drawn: weekGrid,
    chapter: 'Planificar la semana',
    title: 'La semana entera, de un vistazo',
    body: 'Cada columna es un día y cada línea un ejercicio, con sus series, repeticiones, carga y esfuerzo. Los días sin sesión quedan estrechos, como descanso.',
    points: [
      'Arrastra un ejercicio para cambiarlo de orden o de día.',
      'El + de un día de descanso crea una sesión ahí.',
      'Debajo, la carga total de la semana y cuánto sube o baja frente a la anterior.',
    ],
    ...EDITOR,
    prepare: [editing, copied],
    target: '.wg-days',
    keep: ['.week-context'],
  },
  {
    id: 'open-exercise',
    drawn: weekGrid,
    chapter: 'Planificar la semana',
    title: 'Abre un ejercicio para editarlo',
    body: 'Al pulsar una línea se abre debajo ese ejercicio, serie a serie. La semana se queda arriba, a la vista, mientras editas.',
    task: 'Pulsa el press de banca del miércoles.',
    ...EDITOR,
    prepare: [editing, copied, noPanel, dayOpen],
    target: `${WEDNESDAY} .wg-list li:first-child .wg-line`,
    until: `${WEDNESDAY}[data-selected]`,
  },
  {
    id: 'set-load',
    chapter: 'Planificar la semana',
    title: 'Cada serie tiene su propia pauta',
    body: 'Repeticiones, esfuerzo y kilos, serie a serie. Escribes y pasas a la siguiente casilla con Tab o Intro; lo que pongas en la primera serie puede bajar a las demás.',
    task: 'Cambia los kilos de la primera serie: escribe, por ejemplo, 50.',
    ...EDITOR,
    prepare: [editing, copied, noPanel, dayOpen],
    target: KILOS,
    keep: [`${PRESCRIPTION} .set-rows`, '.wg-days'],
    fill: '50',
    watch: valueOf(KILOS),
  },
  {
    id: 'set-add',
    chapter: 'Planificar la semana',
    title: 'Añade o quita series',
    body: 'La X de la derecha quita una serie. El número de la izquierda cambia su tipo: calentamiento, top set o back-off, para pautar una serie pesada y el resto como porcentaje de ella.',
    task: 'Pulsa «+ Serie» para añadir una.',
    ...EDITOR,
    prepare: [editing, copied, noPanel, dayOpen],
    target: `${PRESCRIPTION} .set-add`,
    keep: [`${PRESCRIPTION} .set-rows`, '.wg-days'],
    watch: count(`${PRESCRIPTION} input[aria-label^="Repeticiones de la serie"]`),
  },
  {
    id: 'set-history',
    drawn: setHistory,
    chapter: 'Planificar la semana',
    title: 'Pautas con su historial delante',
    body: 'Junto a tu pauta está lo que el atleta hizo de verdad la última vez, serie a serie, y a la derecha sus últimas sesiones con ese ejercicio. No tienes que salir del editor para decidir si subes o mantienes.',
    points: ['Pulsa una fecha de «Últimas sesiones» para ver esa sesión completa.'],
    ...EDITOR,
    prepare: [editing, copied, noPanel, dayOpen],
    target: `${PRESCRIPTION} .set-trend`,
    keep: [`${PRESCRIPTION} .set-rows`, '.wg-days'],
  },
  {
    id: 'exercise-head',
    chapter: 'Planificar la semana',
    title: 'Nota, variante y opciones del ejercicio',
    body: 'La casilla junto al nombre es la nota que leerá el atleta al llegar a ese ejercicio: técnica, tempo, sensaciones.',
    points: [
      '«Agarre o variante» concreta cómo lo quieres: agarre cerrado, en máquina…',
      'Los tres puntos abren descanso, superserie y enviar el ejercicio a otro día.',
      'La X quita el ejercicio de la sesión.',
    ],
    ...EDITOR,
    prepare: [editing, copied, noPanel, dayOpen],
    target: `${PRESCRIPTION} .set-card-head`,
    keep: ['.wg-days'],
  },
  {
    id: 'add-open',
    drawn: addInGrid,
    chapter: 'Planificar la semana',
    title: 'Añade un ejercicio a un día',
    body: 'Cada día tiene su «+ Ejercicio» al pie de la columna.',
    task: 'Pulsa «+ Ejercicio» en el miércoles.',
    ...EDITOR,
    prepare: [editing, copied, noPanel],
    target: `${WEDNESDAY} .wg-add`,
    until: '.ex-panel',
  },
  {
    id: 'add-search',
    drawn: addInGrid,
    chapter: 'Planificar la semana',
    title: 'Busca en el catálogo',
    body: 'El buscador entiende nombres, músculos y material. Tus favoritos y los que más usas salen primero, y los ejercicios que hayas vetado para este atleta aparecen marcados.',
    task: 'Escribe «curl» en el buscador.',
    ...EDITOR,
    prepare: [editing, copied, noPanel, { click: `${WEDNESDAY} .wg-add`, until: '.ex-panel' }],
    target: '.ex-panel input[aria-label^="Buscar ejercicio"]',
    keep: ['.ex-panel'],
    fill: 'curl',
    watch: valueOf('.ex-panel input[aria-label^="Buscar ejercicio"]'),
  },
  {
    id: 'add-pick',
    drawn: addInGrid,
    chapter: 'Planificar la semana',
    title: 'Elige uno y ya está en la sesión',
    body: 'Entra con una pauta de partida (3 series de 8 a 12) que luego ajustas. La estrella de cada resultado lo guarda como favorito.',
    task: 'Pulsa el primer resultado.',
    ...EDITOR,
    prepare: [editing, copied, noPanel, { click: `${WEDNESDAY} .wg-add`, until: '.ex-panel' }],
    target: '.exs-results .exs-pick',
    keep: [WEDNESDAY],
    watch: count(`${WEDNESDAY} .wg-line`),
  },
  {
    id: 'panels',
    chapter: 'Planificar la semana',
    title: 'Dos ayudas junto a la semana',
    body: 'Estos iconos abren un panel de apoyo debajo de la semana, sin perderla de vista: tu biblioteca y las notas de la semana.',
    task: 'Pulsa «Biblioteca».',
    ...EDITOR,
    prepare: [editing, copied, noPanel],
    target: '[data-week-panel="library"]',
    room: ['.week-quick'],
    until: '[data-tour="library-insert"]',
  },
  {
    id: 'panel-library',
    chapter: 'Planificar la semana',
    title: 'Inserta algo que ya tienes hecho',
    body: 'Son tus plantillas: sesiones, semanas y bloques guardados. Eliges una para ver sus sesiones y puedes añadir una sesión entera a un día, solo algunos ejercicios o la semana completa. Lo insertado es una copia: lo adaptas a este atleta sin tocar la plantilla.',
    ...EDITOR,
    prepare: [
      editing,
      copied,
      {
        click: '[data-week-panel="library"][aria-pressed="false"]',
        until: '[data-tour="library-insert"]',
      },
    ],
    target: '[data-tour="library-insert"]',
  },
  {
    id: 'notes-open',
    chapter: 'Planificar la semana',
    title: 'Las notas de la semana',
    body: 'El tercer icono guarda lo que explica la semana: su objetivo, tu comentario para el atleta y tus notas privadas.',
    task: 'Pulsa «Notas de la semana».',
    ...EDITOR,
    prepare: [editing, copied],
    target: '[data-week-panel="notes"]',
    until: '[data-tour="week-comment"]',
  },
  {
    id: 'intent',
    chapter: 'Planificar la semana',
    title: 'Di qué tipo de semana es',
    body: 'Progresión, mantenimiento, descarga, test o competición. Queda escrito bajo la semana y en el bloque, y si marcas «Descarga» aparece un botón que aligera todas las sesiones de un clic, partiendo de la semana anterior.',
    ...EDITOR,
    prepare: [editing, copied],
    target: '[data-tour="week-intent"]',
  },
  {
    id: 'comment',
    chapter: 'Planificar la semana',
    title: 'Explícale la semana al atleta',
    body: 'Este comentario es público: Lucía lo lee junto a sus sesiones. Es el sitio para decirle qué priorizar.',
    task: 'Escríbele algo, por ejemplo «Semana suave: prioriza dormir».',
    ...EDITOR,
    prepare: [editing, copied, notesOpen],
    target: '[data-tour="week-comment"] textarea',
    fill: 'Semana suave: prioriza dormir y la técnica.',
    watch: valueOf('[data-tour="week-comment"] textarea'),
  },
  {
    id: 'private',
    chapter: 'Planificar la semana',
    title: 'Y lo que es solo para ti',
    body: '«Qué cambias esta semana y por qué» y las notas privadas son tu cuaderno: el atleta nunca las ve. Dentro de un mes te dirán por qué bajaste la carga hoy.',
    ...EDITOR,
    prepare: [editing, copied, notesOpen],
    target: '[data-tour="week-private"]',
  },

  // ───────────────────────── Publicar ─────────────────────────
  {
    id: 'preview-open',
    chapter: 'Publicar',
    title: 'Mírala como la verá el atleta',
    body: 'Antes de entregar nada, el ojo cambia el editor por la vista del atleta.',
    task: 'Pulsa el icono del ojo.',
    ...EDITOR,
    prepare: [copied, editing, noPanel],
    target: '[data-tour="student-preview"]',
    until: '[aria-label="Vista previa del bloque"]',
  },
  {
    id: 'preview',
    chapter: 'Publicar',
    title: 'Esto es lo que recibe',
    body: 'Sus sesiones por día, con cargas, descansos y tus notas en cursiva, y arriba tu comentario de la semana. Tus notas privadas no aparecen. Si algo se lee raro aquí, se leerá raro en su móvil.',
    ...EDITOR,
    prepare: [
      copied,
      {
        click: '[data-tour="student-preview"][aria-pressed="false"]',
        until: '[aria-label="Vista previa del bloque"]',
      },
    ],
    target: '[aria-label="Vista previa del bloque"]',
  },
  {
    id: 'preview-close',
    chapter: 'Publicar',
    title: 'Vuelve al editor',
    body: 'El mismo botón deshace el cambio de vista.',
    task: 'Pulsa otra vez el ojo.',
    ...EDITOR,
    prepare: [
      copied,
      {
        click: '[data-tour="student-preview"][aria-pressed="false"]',
        until: '[aria-label="Vista previa del bloque"]',
      },
    ],
    target: '[data-tour="student-preview"]',
    until: '[data-tour="student-preview"][aria-pressed="false"]',
  },
  {
    id: 'autosave',
    chapter: 'Publicar',
    title: 'Se guarda sola; el atleta aún no la ve',
    body: 'No hay botón de guardar: mientras trabajas, la semana se guarda como borrador. Si algún cambio no llega a guardarse, te avisa aquí. Un borrador es tuyo. El atleta no ve nada hasta que publicas.',
    ...EDITOR,
    prepare: [copied, editing],
    // El estado se oculta en pantallas medianas: la barra se ve siempre.
    target: '.week-bar',
    pad: 6,
  },
  {
    id: 'publish',
    chapter: 'Publicar',
    title: 'Publica la semana',
    body: 'Publicar es entregar. El botón solo está resaltado cuando hay algo nuevo que entregar.',
    task: 'Pulsa «Publicar semana».',
    ...EDITOR,
    prepare: [copied, editing],
    target: '[data-tour="week-publish"] button',
    until: `${DIALOG}, .week-published`,
  },
  {
    id: 'publish-confirm',
    chapter: 'Publicar',
    title: 'Lee el resumen y confirma',
    body: 'Antes de entregarla te dice cuántas sesiones y series verá el atleta, desde qué día y a qué sustituye. Estás en la demo: publica tranquilo.',
    task: 'Pulsa «Publicar semana» para confirmar.',
    ...EDITOR,
    prepare: [
      copied,
      editing,
      {
        click: '[data-tour="week-publish"] button:not(:disabled)',
        until: `${DIALOG}, .week-published`,
      },
    ],
    target: '[role="alertdialog"] .btn-primary, [role="dialog"] .btn-primary',
    room: [DIALOG],
    pad: 4,
    until: '.week-published',
  },
  {
    id: 'published',
    chapter: 'Publicar',
    title: 'Publicada',
    body: 'El botón pasa a «Publicada» y se apaga. Si después cambias algo, vuelve a encenderse como «Publicar cambios»: el atleta sigue viendo la versión anterior hasta que confirmes.',
    ...EDITOR,
    prepare: [
      copied,
      editing,
      {
        click: '[data-tour="week-publish"] button:not(:disabled)',
        until: `${DIALOG}, .week-published`,
      },
      {
        click: '[role="alertdialog"] .btn-primary, [role="dialog"] .btn-primary',
        until: '.week-published',
      },
    ],
    target: '[data-tour="week-publish"]',
  },
  {
    id: 'block-open',
    chapter: 'Publicar',
    title: 'Varias semanas a la vez',
    body: 'Cuando planificas a un mes vista, la vista Bloque pone las semanas en filas.',
    task: 'Pulsa «Bloque».',
    ...EDITOR,
    prepare: [editing],
    target: '.week-toolbar .segmented-option[data-value="block"]',
    untilPath: /vista=bloque/,
  },
  {
    id: 'block',
    chapter: 'Publicar',
    title: 'El bloque: semanas en fila',
    body: 'Cada fila es una semana con su estado (sin preparar, borrador, publicada) y su tipo. Desde aquí abres cualquiera para escribirla, repites una semana en las siguientes y publicas de golpe todas las que estén completas.',
    points: [
      'Con «Guardar como bloque» le pones nombre y final a un tramo de 2 a 12 semanas.',
      '«Guardar en la biblioteca» lo convierte en plantilla para otros atletas.',
    ],
    path: `${WEEK}&vista=bloque`,
    at: onLucia('semana', 'bloque'),
    target: '.block-week',
  },

  // ───────────────────────── Seguimiento y progreso ─────────────────────────
  {
    id: 'checkins-open',
    chapter: 'Seguimiento y progreso',
    title: 'Su seguimiento semanal',
    body: 'Cada semana, el día acordado, el atleta te envía cómo le ha ido. El número junto a «Seguimientos» son los que esperan tu respuesta.',
    task: 'Pulsa «Seguimientos» en el menú de Lucía.',
    path: WEEK,
    at: (path) => new URL(path, 'http://tour.invalid').pathname === LUCIA,
    target: '.athlete-tabs [data-athlete-nav~="revisiones"]',
    untilPath: /seccion=revisiones/,
  },
  {
    id: 'checkin-read',
    chapter: 'Seguimiento y progreso',
    title: 'Lee cómo le ha ido',
    body: 'Sus valoraciones de 1 a 5, el peso medio de la semana, las respuestas a tus preguntas y sus notas. A la derecha, día a día, si entrenó, comió y se pesó, con un botón para comentarle un día concreto.',
    points: [
      'Energía 2 de 5 y poco sueño: cuadra con la sentadilla que se le hizo pesada.',
      'Arriba puedes cambiar a seguimientos de semanas anteriores.',
    ],
    path: section('revisiones'),
    at: onLucia('revisiones'),
    target: '[data-tour="checkin-card"]',
    pad: 0,
  },
  {
    id: 'checkin-reply',
    chapter: 'Seguimiento y progreso',
    title: 'Respóndele',
    body: 'Tu respuesta le llega con un aviso y queda guardada junto a ese seguimiento, así la conversación de cada semana no se mezcla con las demás.',
    task: 'Escríbele una respuesta en el recuadro.',
    path: section('revisiones'),
    at: onLucia('revisiones'),
    target: '.checkin-reply textarea',
    fill: 'Gracias, Lucía. Te he dejado una semana más suave: prioriza dormir y hablamos el domingo.',
    watch: valueOf('.checkin-reply textarea'),
  },
  {
    id: 'checkin-send',
    chapter: 'Seguimiento y progreso',
    title: 'Envía la respuesta',
    body: 'Al enviarla, el seguimiento deja de contar como pendiente en Inicio, en la lista de atletas y en su menú.',
    task: 'Pulsa «Responder».',
    path: section('revisiones'),
    at: onLucia('revisiones'),
    target: '.checkin-reply button[type="submit"]',
    keep: ['.checkin-reply'],
    watch: valueOf('.checkin-reply textarea'),
  },
  {
    id: 'workouts-open',
    drawn: sideRail,
    chapter: 'Seguimiento y progreso',
    title: 'Los entrenos que ha hecho',
    body: 'Todo lo que el atleta registra entrenando llega aquí, lo hayas pautado tú o lo haya hecho por libre.',
    task: 'Pulsa «Entrenos hechos».',
    path: section('revisiones'),
    at: (path) => new URL(path, 'http://tour.invalid').pathname === LUCIA,
    target: '.athlete-tabs [data-athlete-nav="entrenos"]',
    untilPath: /\/entrenos(\?|$)/,
  },
  {
    id: 'workouts',
    chapter: 'Seguimiento y progreso',
    title: 'Semana, historial y estadísticas',
    body: 'Semana enseña lo entrenado estos días, con series, volumen y tiempo. Historial busca cualquier sesión pasada por nombre u origen. Estadísticas resume cuánto entrena y cómo progresa en cada ejercicio.',
    path: `${LUCIA}/entrenos`,
    at: onPage(`${LUCIA}/entrenos`),
    target: '[data-tour="training-history"]',
  },
  {
    id: 'workout-open',
    chapter: 'Seguimiento y progreso',
    title: 'Abre una sesión',
    body: 'Cada tarjeta es un entreno registrado, con el resumen de lo que hizo.',
    task: 'Pulsa la sesión para verla entera.',
    path: `${LUCIA}/entrenos`,
    at: onPage(`${LUCIA}/entrenos`),
    target: 'a.ew-session',
    untilPath: /\/entrenos\/tour-workout/,
  },
  {
    id: 'workout-detail',
    chapter: 'Seguimiento y progreso',
    title: 'Serie a serie, con tu comentario',
    body: 'Ves cada serie con sus kilos, repeticiones y esfuerzo, las notas que dejó el atleta y, si la sesión venía de tu pauta, lo que le habías pedido. Abajo puedes dejarle un comentario sobre este entreno en concreto.',
    at: (path) => /\/entrenos\/tour-workout/.test(path),
    path: `${LUCIA}/entrenos`,
    prepare: [{ click: 'a.ew-session', until: '.wr' }],
    target: '.wr-card',
    room: ['.wr-stats', '.wr-quote'],
  },
  {
    id: 'progress-open',
    drawn: sideRail,
    chapter: 'Seguimiento y progreso',
    title: 'Peso, pasos y calorías',
    body: 'Lo que el atleta registra cada día fuera del gimnasio se junta en Progreso.',
    task: 'Pulsa «Tracking semanal».',
    path: `${LUCIA}/entrenos`,
    at: (path) => path.startsWith(LUCIA),
    target: '.athlete-tabs [data-athlete-nav="progreso"]',
    untilPath: /seccion=progreso/,
  },
  {
    id: 'progress',
    chapter: 'Seguimiento y progreso',
    title: 'Una fila por semana, un día por casilla',
    body: 'A la izquierda, la media de la semana y cuánto cambia respecto a la anterior. A la derecha, cada día con su peso, sus pasos y sus calorías, comparados con los objetivos que acordasteis.',
    points: [
      'Los botones de arriba muestran u ocultan cada dato.',
      'Pulsa la fecha de una semana para abrir su registro completo.',
    ],
    path: section('progreso'),
    at: onLucia('progreso'),
    target: '.coach-tracking-toggle',
    keep: ['.coach-client-content'],
  },
  {
    id: 'metrics-open',
    chapter: 'Seguimiento y progreso',
    title: 'La tendencia larga',
    body: 'Para ver la evolución de meses y no de días, están las métricas.',
    task: 'Pulsa «Métricas».',
    path: section('progreso'),
    at: (path) => path.startsWith(LUCIA),
    target: '.athlete-tabs [data-athlete-nav="metricas"]',
    untilPath: /seccion=metricas/,
  },
  {
    id: 'metrics',
    chapter: 'Seguimiento y progreso',
    title: 'Gráficas, objetivo y fotos',
    body: 'El peso con su tendencia y lo que falta para el objetivo acordado, los pasos por semana y las fotos de progreso que el atleta quiera compartir contigo.',
    path: section('metricas'),
    at: onLucia('metricas'),
    target: '.coach-client-content',
    pad: 0,
  },

  // ───────────────────────── Nutrición y especialidades ─────────────────────────
  {
    id: 'plan-open',
    drawn: sideRail,
    chapter: 'Nutrición y especialidades',
    title: 'La pauta de nutrición',
    body: 'Si llevas también su alimentación, aquí le marcas calorías y macros.',
    task: 'Pulsa «Pauta de nutrición».',
    path: section('metricas'),
    at: (path) => path.startsWith(LUCIA),
    target: '.athlete-tabs [data-athlete-nav="pauta"]',
    untilPath: /seccion=pauta/,
  },
  {
    id: 'plan',
    chapter: 'Nutrición y especialidades',
    title: 'Días de entreno y días de descanso',
    body: 'Cada tipo de día tiene sus calorías y sus gramos de proteína, hidratos y grasa. Puedes quedarte en los números o añadir comidas con alimentos concretos.',
    points: [
      '«Usar pauta de biblioteca» parte de una que ya tengas guardada.',
      '«Vista previa» enseña cómo la verá el atleta.',
      'Al publicar, tu pauta sustituye a sus propios objetivos mientras esté activa. Cada versión queda en el historial.',
    ],
    path: section('pauta'),
    at: onLucia('pauta'),
    target: '[data-tour="nutrition-plan"]',
    pad: 0,
  },
  {
    id: 'diary-open',
    chapter: 'Nutrición y especialidades',
    title: 'Lo que come de verdad',
    body: 'La pauta es lo que pides; el diario es lo que pasa.',
    task: 'Pulsa «Diario de comidas».',
    path: section('pauta'),
    at: (path) => path.startsWith(LUCIA),
    target: '.athlete-tabs a[data-athlete-nav="nutricion"]',
    untilPath: /seccion=nutricion/,
  },
  {
    id: 'diary',
    chapter: 'Nutrición y especialidades',
    title: 'Su diario, día a día',
    body: 'Las calorías de cada día frente al objetivo y, al abrir un día, cada comida con sus alimentos. Puedes dejarle un comentario en un día concreto, que le llega como aviso.',
    path: section('nutricion'),
    at: onLucia('nutricion'),
    target: '.coach-client-content',
    pad: 0,
  },
  {
    id: 'power-open',
    drawn: sideRail,
    chapter: 'Nutrición y especialidades',
    title: 'Herramientas de powerlifting',
    body: 'Esta pestaña solo aparece en los atletas a los que les activas la especialidad, en sus ajustes.',
    task: 'Pulsa «Powerlifting».',
    path: section('nutricion'),
    at: (path) => path.startsWith(LUCIA),
    target: '.athlete-tabs [data-athlete-nav="powerlifting"]',
    untilPath: /seccion=powerlifting/,
  },
  {
    id: 'power',
    chapter: 'Nutrición y especialidades',
    title: 'Marcas, competiciones y progreso',
    body: 'En el perfil guardas sus marcas y su training max de sentadilla, banca y peso muerto: con eso puedes pautar en porcentajes y la app calcula los kilos. Competiciones prepara cada cita con sus intentos, y el seguimiento analiza los tres movimientos con lo que registra.',
    path: section('powerlifting'),
    at: onLucia('powerlifting'),
    target: '[aria-label="Apartados de powerlifting"]',
  },
  {
    id: 'manage-open',
    chapter: 'Nutrición y especialidades',
    title: 'Los ajustes de este atleta',
    body: 'Lo que configuras aquí vale solo para Lucía, sin cambiar a los demás.',
    task: 'Pulsa «Ajustes del atleta».',
    path: section('powerlifting'),
    at: (path) => path.startsWith(LUCIA),
    target: '.athlete-tabs [data-athlete-nav~="gestion"]',
    untilPath: /seccion=gestion/,
  },
  {
    id: 'manage',
    chapter: 'Nutrición y especialidades',
    title: 'Cuatro apartados por atleta',
    body: 'Objetivo y servicios es lo que acordasteis. Ejercicios vetados son los que no quieres ponerle, y el buscador te avisa. Seguimiento cambia su día de envío y sus preguntas. Permisos y relación enseña qué te deja ver y permite terminar la relación.',
    path: section('gestion'),
    at: onLucia('gestion'),
    target: '.athlete-manage-tabs',
  },

  // ───────────────────────── Biblioteca ─────────────────────────
  {
    id: 'library-open',
    chapter: 'Biblioteca',
    title: 'Lo que preparas una vez',
    body: 'Salimos de la ficha. La Biblioteca guarda todo lo que reutilizas entre atletas.',
    task: 'Pulsa «Biblioteca», el cuarto icono del menú.',
    path: section('gestion'),
    at: (path) => path.startsWith(LUCIA),
    target: '[data-tour-nav="/entrenador/planificacion"]',
    mobile: { task: 'Pulsa «Biblioteca», dentro de «Más».' },
    untilPath: /^\/entrenador\/planificacion/,
  },
  {
    id: 'library-tabs',
    chapter: 'Biblioteca',
    title: 'Cinco tipos de recurso',
    body: 'Sesiones sueltas, semanas completas, bloques de varias semanas, pautas de nutrición y recetas. El número de cada pestaña es cuántos tienes.',
    task: 'Pulsa «Semanas».',
    path: '/entrenador/planificacion',
    at: onPage('/entrenador/planificacion'),
    target: '#biblioteca-tab-semanas',
    room: ['[role="tablist"]'],
    until: '#biblioteca-tab-semanas[aria-selected="true"]',
  },
  {
    id: 'library-row',
    chapter: 'Biblioteca',
    title: 'Qué puedes hacer con cada uno',
    body: 'Cada recurso se abre al pulsar su nombre y tiene sus acciones a la derecha.',
    points: [
      'La estrella lo marca como favorito, para encontrarlo antes.',
      '«Aplicar a…» lo lleva a un atleta: él recibe una copia que adaptas a su medida.',
      'La etiqueta lo clasifica por tipo, material y duración; después, duplicar y borrar.',
    ],
    path: '/entrenador/planificacion',
    at: onPage('/entrenador/planificacion'),
    target: '.coach-library-panel',
  },
  {
    id: 'library-new',
    chapter: 'Biblioteca',
    title: 'Crea una plantilla nueva',
    body: 'El botón de arriba crea un recurso del tipo de la pestaña en la que estás: aquí, una semana.',
    task: 'Pulsa «Nueva semana».',
    path: '/entrenador/planificacion',
    at: onPage('/entrenador/planificacion'),
    target: 'a.btn-primary[href*="/entrenador/programas/nuevo"]',
    untilPath: /^\/entrenador\/programas\/nuevo/,
  },
  {
    id: 'template-editor',
    chapter: 'Biblioteca',
    title: 'El editor de plantillas',
    body: 'Le pones nombre, eliges cuántas semanas dura y vas día por día añadiendo ejercicios desde el buscador de la derecha. Funciona igual que el editor de la semana, pero sin atleta: es un molde.',
    points: [
      '«Guardar borrador» la deja a medias; «Guardar» la da por terminada.',
      'Guardar aquí nunca cambia lo que ya tienen tus atletas.',
    ],
    path: '/entrenador/programas/nuevo?tipo=semana',
    at: onPage('/entrenador/programas/nuevo'),
    target: '.main-content-inner',
    pad: 0,
  },

  // ───────────────────────── Seguimientos y ajustes ─────────────────────────
  {
    id: 'reviews-open',
    chapter: 'Seguimientos y ajustes',
    title: 'Todos los seguimientos juntos',
    body: 'Has respondido a Lucía desde su ficha. Cuando tienes muchos atletas, es más cómodo responderlos seguidos.',
    task: 'Pulsa «Seguimientos», el tercer icono.',
    path: '/entrenador/programas/nuevo?tipo=semana',
    at: () => true,
    target: '[data-tour-nav="/entrenador/revisiones"]',
    untilPath: /^\/entrenador\/revisiones/,
  },
  {
    id: 'reviews',
    chapter: 'Seguimientos y ajustes',
    title: 'Tu bandeja de seguimientos',
    body: '«Por responder» son los que te han enviado. «Esperando al atleta», a quién se le ha pasado la fecha. «Agenda semanal» reparte a tus atletas por el día en que les toca, para que sepas qué te llega cada día.',
    path: '/entrenador/revisiones',
    at: onPage('/entrenador/revisiones'),
    target: '.coach-chip',
    room: ['.coach-chip:nth-of-type(3)'],
    keep: ['.main-content-inner'],
  },
  {
    id: 'settings-open',
    chapter: 'Seguimientos y ajustes',
    title: 'Tu forma de trabajar',
    body: 'Queda lo que se configura una vez y vale para todos tus atletas: cómo te presentas y cómo pautas.',
    task: 'Pulsa «Ajustes», el último icono.',
    path: '/entrenador/revisiones',
    at: () => true,
    target: '[data-tour-nav="/entrenador/ajustes"]',
    mobile: { task: 'Pulsa «Ajustes», dentro de «Más».' },
    untilPath: /^\/entrenador\/ajustes/,
  },
  {
    id: 'settings',
    chapter: 'Seguimientos y ajustes',
    title: 'Perfil: cómo te ven',
    body: 'Tu nombre profesional y tu presentación es lo que lee un atleta al abrir tu invitación. La especialidad esconde las herramientas que no usas, y también eliges cómo llamas a quien llevas: atletas, clientes o pacientes.',
    path: '/entrenador/ajustes',
    at: onPage('/entrenador/ajustes'),
    target: '[data-tour="professional-settings"]',
    pad: 0,
  },
  {
    id: 'settings-prescribe',
    chapter: 'Seguimientos y ajustes',
    title: 'Los demás apartados',
    body: 'Incorporaciones fija con qué servicios nace cada invitación. Ejercicios guarda los tuyos propios. Avisos activa las notificaciones en este dispositivo.',
    task: 'Pulsa «Forma de pautar».',
    path: '/entrenador/ajustes',
    at: onPage('/entrenador/ajustes'),
    target: 'a[href*="apartado=pautar"]',
    untilPath: /apartado=pautar/,
  },
  {
    id: 'settings-prescribe-info',
    chapter: 'Seguimientos y ajustes',
    title: 'Cómo marcas la intensidad',
    body: 'Si trabajas con RPE, con RIR o sin esfuerzo, y si las mancuernas se apuntan por mancuerna o sumadas. Es tu forma habitual; un atleta concreto puede tener otra en sus ajustes.',
    path: '/entrenador/ajustes?apartado=pautar',
    at: (path) => /apartado=pautar/.test(path),
    target: '.main-content-inner section.card, .main-content-inner form',
    pad: 0,
  },
  {
    id: 'settings-questions',
    drawn: sideMenu,
    chapter: 'Seguimientos y ajustes',
    title: 'Las preguntas del seguimiento',
    body: 'El seguimiento siempre pide energía, sueño y cumplimiento. Las preguntas abiertas son tuyas.',
    task: 'Pulsa «Preguntas del seguimiento».',
    path: '/entrenador/ajustes?apartado=pautar',
    at: onPage('/entrenador/ajustes'),
    target: 'a[href*="apartado=seguimiento"]',
    untilPath: /apartado=seguimiento/,
  },
  {
    id: 'settings-questions-info',
    chapter: 'Seguimientos y ajustes',
    title: 'Pregunta lo que necesitas saber',
    body: 'Estas preguntas las reciben todos tus atletas cada semana. Añade, quita o reescribe las que quieras; si uno necesita otras, se las cambias solo a él en sus ajustes.',
    path: '/entrenador/ajustes?apartado=seguimiento',
    at: (path) => /apartado=seguimiento/.test(path),
    target: '[data-tour="checkin-template"]',
    pad: 0,
  },
  {
    id: 'account-open',
    drawn: sideMenu,
    chapter: 'Seguimientos y ajustes',
    title: 'Tu cuenta, al pie del menú',
    body: 'Lo que no es del día a día está en el menú de tu cuenta.',
    task: 'Pulsa tu inicial, abajo a la izquierda.',
    path: '/entrenador/ajustes',
    at: onPage('/entrenador/ajustes'),
    prepare: [
      {
        click: '[data-tour-nav="cuenta"][aria-expanded="true"]',
        until: '[data-tour-nav="cuenta"][aria-expanded="false"]',
      },
    ],
    target: '[data-tour-nav="cuenta"]',
    until: '[data-tour-nav="/entrenador/guia"]',
  },
  {
    id: 'account',
    drawn: sideMenu,
    chapter: 'Seguimientos y ajustes',
    title: 'Suscripción, utilidades y este tour',
    body: isAndroidApp()
      ? 'Suscripción enseña tu plan y cuántos atletas admite. Utilidades reúne las calculadoras. Y «Tour» abre esta guía siempre que quieras repasar algo.'
      : 'Suscripción enseña tu plan, cuántos atletas admite y cómo ampliarlo. Utilidades reúne las calculadoras. Y «Tour» abre esta guía siempre que quieras repasar algo.',
    path: '/entrenador/ajustes',
    at: onPage('/entrenador/ajustes'),
    prepare: [
      {
        click: '[data-tour-nav="cuenta"][aria-expanded="false"]',
        until: '[data-tour-nav="/entrenador/guia"]',
      },
    ],
    target: '[data-tour-nav="/entrenador/plan"]',
    room: ['[data-tour-nav="/utilities"]', '[data-tour-nav="/entrenador/guia"]'],
  },
  {
    id: 'finish',
    chapter: 'Seguimientos y ajustes',
    title: 'Ya sabes manejarla',
    body: 'Has invitado a un atleta, revisado su semana, preparado y publicado la siguiente, respondido su seguimiento y pasado por su progreso, su nutrición, tu biblioteca y tus ajustes. Lo que has hecho aquí se queda en la demo: tu cuenta está como la dejaste.',
    points: [
      'Para repasar un capítulo, entra en «Tour» desde el menú de tu cuenta.',
      'El siguiente paso de verdad: invita a tu primer atleta.',
    ],
    path: '/entrenador',
  },
];

/**
 * Short routes by what the coach does: only the chapters their work lives in. The full route
 * keeps every chapter for whoever wants the whole app.
 */
export const TOUR_ROUTES = {
  fuerza: {
    label: 'Fuerza y powerlifting',
    description: 'Preparar y publicar la semana, responder el seguimiento y ver el progreso.',
    chapters: [
      'Empezamos',
      'La ficha del atleta',
      'Planificar la semana',
      'Publicar',
      'Seguimiento y progreso',
    ],
  },
  nutricion: {
    label: 'Nutrición',
    description: 'Invitar, el seguimiento y el progreso que comparte, y la pauta de nutrición.',
    chapters: [
      'Empezamos',
      'Tus atletas',
      'La ficha del atleta',
      'Seguimiento y progreso',
      'Nutrición y especialidades',
    ],
  },
  peso: {
    label: 'Pérdida de peso',
    description: 'Invitar, poner una semana sencilla, ver peso y pasos, y responder.',
    chapters: [
      'Empezamos',
      'Tus atletas',
      'Planificar la semana',
      'Publicar',
      'Seguimiento y progreso',
    ],
  },
  completo: {
    label: 'Completo',
    description: 'Toda la aplicación, capítulo a capítulo.',
    chapters: [...new Set(COACH_TOUR_STEPS.map((step) => step.chapter))],
  },
} as const satisfies Record<
  string,
  { label: string; description: string; chapters: readonly string[] }
>;

export type TourRoute = keyof typeof TOUR_ROUTES;

export const onPhone = (width: number) => !sideMenu(width);

/** The steps of a route, as the screens are drawn at a window width. */
export function tourSteps(route: TourRoute | undefined, width = Infinity): CoachTourStep[] {
  const chapters: readonly string[] = TOUR_ROUTES[route ?? 'completo'].chapters;
  const steps = COACH_TOUR_STEPS.filter(
    (step) => chapters.includes(step.chapter) && (step.drawn?.(width) ?? true),
  ).map((step) => ({
    ...step,
    ...(sideRail(width) ? undefined : step.cards),
    ...(onPhone(width) ? step.mobile : undefined),
    prepare: step.prepare?.filter(({ drawn }) => drawn?.(width) ?? true),
  }));
  // Whatever the route, it ends on the same goodbye.
  const finish = COACH_TOUR_STEPS[COACH_TOUR_STEPS.length - 1];
  return steps.some((step) => step.id === finish.id) ? steps : [...steps, finish];
}
