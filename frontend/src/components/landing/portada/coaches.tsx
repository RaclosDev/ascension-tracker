import type { CSSProperties } from 'react';
import { Reveal, useInView } from './reveal';
import LandingCoaches from '../LandingCoaches';

// The coaches' landing: the week panel, the weekly review with its traffic light, the athletes'
// list and the plans. Names and figures are the demo coach's.

type Row = {
  initials: string;
  hue: string;
  name: string;
  sub: string;
  tone?: 'bad' | 'warn';
  action?: string;
};

const DUE: Row[] = [
  { initials: 'NP', hue: '#f1d9a8', name: 'Nuria Prado', sub: 'Borrador', action: 'Terminar' },
  { initials: 'CS', hue: '#d9d4cc', name: 'Carla Soto', sub: 'Borrador', action: 'Terminar' },
  { initials: 'EC', hue: '#e8c0b0', name: 'Elena Costa', sub: 'Sin preparar', action: 'Preparar' },
  { initials: 'SL', hue: '#cfd8e3', name: 'Sergio Luna', sub: 'Borrador', action: 'Terminar' },
];
const LOGGED: Row[] = [
  { initials: 'CS', hue: '#d9d4cc', name: 'Carla Soto', sub: 'Hace 10 días', tone: 'bad' },
  { initials: 'NP', hue: '#f1d9a8', name: 'Nuria Prado', sub: 'Hoy' },
  { initials: 'LV', hue: '#ecd2c4', name: 'Lucía Vega', sub: 'Hoy' },
  { initials: 'HR', hue: '#c9b8a8', name: 'Hugo Ramos', sub: 'Hoy' },
];
const CHECKINS: Row[] = [
  {
    initials: 'NP',
    hue: '#f1d9a8',
    name: 'Nuria Prado',
    sub: 'Energía 3/5 · Sueño 3/5',
    action: 'Responder',
  },
  {
    initials: 'LV',
    hue: '#ecd2c4',
    name: 'Lucía Vega',
    sub: 'Energía 4/5 · Sueño 4/5',
    action: 'Responder',
  },
  {
    initials: 'CS',
    hue: '#d9d4cc',
    name: 'Carla Soto',
    sub: 'Sin enviar · 1 semana tarde',
    tone: 'warn',
    action: 'Ver',
  },
  {
    initials: 'SL',
    hue: '#cfd8e3',
    name: 'Sergio Luna',
    sub: 'Sin enviar · 1 semana tarde',
    tone: 'warn',
    action: 'Ver',
  },
];
const REVIEW: Row[] = [
  {
    initials: 'CS',
    hue: '#d9d4cc',
    name: 'Carla Soto',
    sub: '10 días sin registrar nada',
    tone: 'bad',
  },
  {
    initials: 'LV',
    hue: '#ecd2c4',
    name: 'Lucía Vega',
    sub: 'Pasos al 91 % del objetivo',
    tone: 'warn',
  },
  {
    initials: 'NP',
    hue: '#f1d9a8',
    name: 'Nuria Prado',
    sub: '4 días sin apuntar comidas',
    tone: 'warn',
  },
  { initials: 'EC', hue: '#e8c0b0', name: 'Elena Costa', sub: 'Peso estancado', tone: 'warn' },
  {
    initials: 'SL',
    hue: '#cfd8e3',
    name: 'Sergio Luna',
    sub: 'Sin seguimiento esta semana',
    tone: 'warn',
  },
];

function Person({ row, k, dot = false }: { row: Row; k: number; dot?: boolean }) {
  return (
    <div className="p-li" style={{ '--k': k } as CSSProperties}>
      <span className="p-av" style={{ '--h': row.hue } as CSSProperties} aria-hidden="true">
        {row.initials}
      </span>
      <div>
        <b>{row.name}</b>
        <small className={row.tone && !dot ? `is-${row.tone}` : undefined}>{row.sub}</small>
      </div>
      {dot ? (
        <span className={`p-dot${row.tone === 'bad' ? ' p-dot--bad' : ''}`} aria-hidden="true" />
      ) : row.action ? (
        <span className="p-li__do">{row.action}</span>
      ) : (
        <span className="p-li__go" aria-hidden="true">
          →
        </span>
      )}
    </div>
  );
}

function Column({
  title,
  count,
  note,
  rows,
  start,
}: {
  title: string;
  count?: number;
  note: string;
  rows: Row[];
  start: number;
}) {
  return (
    <div className="p-col">
      <h3>
        {title}
        {count !== undefined && <small> {count}</small>}
      </h3>
      <p>{note}</p>
      <div
        className="p-list"
        role="img"
        aria-label={rows
          .map((r) => `${r.name}: ${r.sub}${r.action ? `, ${r.action.toLowerCase()}` : ''}`)
          .join('. ')}
      >
        {rows.map((r, i) => (
          <Person key={r.name} row={r} k={start + i} />
        ))}
      </div>
    </div>
  );
}

function WeekPanel() {
  const [ref, inView] = useInView<HTMLDivElement>(0.3);
  return (
    <section id="como-funciona" className="p-sec p-wrap" aria-labelledby="p-week-title">
      <Reveal as="p" className="p-eyebrow">
        El lunes por la mañana
      </Reveal>
      <Reveal as="h2" id="p-week-title" className="p-display p-h2" delay={80}>
        Tu semana,
        <br />
        <em>en una pantalla.</em>
      </Reveal>
      <Reveal as="p" className="p-lead" delay={140}>
        Qué semanas te quedan por preparar, quién registró ayer y quién espera tu respuesta. Sin
        abrir un chat por atleta.
      </Reveal>
      <div ref={ref} className={`p-panel3${inView ? ' is-in' : ''}`}>
        <Column
          title="Semanas por entregar"
          count={4}
          note="Semana del 14 al 20 dic · quedan 2 días"
          rows={DUE}
          start={0}
        />
        <Column
          title="Registro al día"
          note="Último registro de cada atleta"
          rows={LOGGED}
          start={1}
        />
        <Column title="Seguimientos" count={2} note="2 por responder" rows={CHECKINS} start={2} />
      </div>
      <p className="p-ejemplo">Panel de ejemplo de la demo del entrenador</p>
    </section>
  );
}

const BOARD = [
  [
    'Lo repetitivo, solo',
    'La semana puede repetirse sola cada viernes, y los borradores se publican de una vez.',
  ],
  [
    'Avisos',
    'Rojo si alguien lleva días sin registrar; naranja si algo se tuerce, como un peso estancado.',
  ],
  [
    'Fuerza',
    'Programas por semanas y bloques, RPE en cada serie y competiciones con sus nueve intentos.',
  ],
  ['Nutrición', 'Pautas con versiones, tus recetas y sus macros, adaptadas a cada atleta.'],
  [
    'Seguimiento',
    'Tus preguntas cada semana, con fotos de progreso y un aviso cuando te responden.',
  ],
  [
    'Invitación',
    'Les mandas un enlace y cada atleta elige qué te comparte: entrenos, comidas, peso o pasos.',
  ],
];

function WeeklyReview() {
  const [ref, inView] = useInView<HTMLDivElement>(0.3);
  return (
    <section id="revision" className="p-sec p-wrap" aria-labelledby="p-review-title">
      <Reveal as="p" className="p-eyebrow">
        Revisión de la semana
      </Reveal>
      <Reveal as="h2" id="p-review-title" className="p-display p-h2" delay={80}>
        Sabes a quién
        <br />
        <em>atender primero.</em>
      </Reveal>
      <div className="p-semaf">
        <div
          ref={ref}
          className={`p-side${inView ? ' is-in' : ''}`}
          role="img"
          aria-label={`Revisión de la semana, ${REVIEW.length} atletas: ${REVIEW.map((r) => `${r.name}, ${r.sub}${r.tone === 'bad' ? ' (urgente)' : r.tone === 'warn' ? ' (aviso)' : ''}`).join('; ')}`}
        >
          <p className="p-side__h">
            <span>Revisión de la semana</span>
            <span>{REVIEW.length}</span>
          </p>
          {REVIEW.map((r, i) => (
            <Person key={r.name} row={r} k={i} dot />
          ))}
        </div>
        <Reveal as="ul" className="p-board" delay={120}>
          {BOARD.map(([title, text]) => (
            <li key={title}>
              <strong>{title}</strong>
              <span>{text}</span>
            </li>
          ))}
        </Reveal>
      </div>
    </section>
  );
}

function AthletesList({ dark }: { dark: boolean }) {
  return (
    <section className="p-sec p-wrap" aria-labelledby="p-list-title">
      <Reveal as="p" className="p-eyebrow">
        En el ordenador
      </Reveal>
      <Reveal as="h2" id="p-list-title" className="p-display p-h2" delay={80}>
        Todos tus atletas,
        <br />
        <em>en una lista.</em>
      </Reveal>
      <Reveal as="p" className="p-lead" delay={140}>
        Ordenados por prioridad: qué semana tienen preparada, cuándo registraron por última vez,
        cómo va su peso y cuál es el siguiente paso.
      </Reveal>
      <Reveal className="p-shot" delay={120}>
        <img
          src={`/landing/coach-atletas-${dark ? 'dark' : 'light'}.webp`}
          srcSet={`/landing/coach-atletas-${dark ? 'dark' : 'light'}-720.webp 720w, /landing/coach-atletas-${dark ? 'dark' : 'light'}.webp 1440w`}
          // Matches .p-shot img: a fixed 1180 px strip on phones (it scrolls), the column above.
          sizes="(max-width: 760px) 1180px, min(1120px, 100vw - 64px)"
          alt="Lista de atletas del panel del entrenador, con su semana, su último registro, su peso y el siguiente paso"
          width="1440"
          height="640"
          loading="lazy"
        />
      </Reveal>
    </section>
  );
}

// The demo coach's strength program, week 1, day 3 (CoachTourFixtures: «Fuerza · base»).
const PROGRAM: [string, string, string, string | null][] = [
  [
    'Press de Banca con Barra',
    '4 × 5 @8 · 50 kg',
    '4 series de 5, a RPE 8, con 50 kg',
    'Pausa de un segundo en el pecho.',
  ],
  ['Remo con Barra', '4 × 8–10 @7 · 45 kg', '4 series de 8 a 10, a RPE 7, con 45 kg', null],
  [
    'Press Militar Sentado con Barra',
    '3 × 8–10 @7 · 30 kg',
    '3 series de 8 a 10, a RPE 7, con 30 kg',
    null,
  ],
];

function TheirApp() {
  return (
    <section className="p-sec p-wrap p-their" aria-labelledby="p-their-title">
      <div>
        <Reveal as="p" className="p-eyebrow">
          Lo que usan tus atletas
        </Reveal>
        <Reveal as="h2" id="p-their-title" className="p-display p-h2" delay={80}>
          Ellos apuntan.
          <br />
          <em>Tú lo ves.</em>
        </Reveal>
        <Reveal as="p" className="p-lead" delay={140}>
          Les preparas la sesión y la abren en su móvil con sus series y sus cargas. Ellos apuntan
          lo que hacen, sus comidas y su peso, y lo que eligen compartir te llega al panel.
        </Reveal>
        <Reveal className="p-prog" delay={180}>
          <p className="p-lbl">Fuerza · base · Semana 1 · Día 3</p>
          <h3 className="p-ttl">Press de banca y tirón</h3>
          <ol>
            {PROGRAM.map(([name, dose, spoken, note]) => (
              <li key={name}>
                <b>{name}</b>
                <span aria-hidden="true">{dose}</span>
                <span className="sr-only">{spoken}</span>
                {note && <small>{note}</small>}
              </li>
            ))}
          </ol>
        </Reveal>
        <p className="p-ejemplo p-ejemplo--start">Programa de ejemplo de la demo</p>
        <Reveal className="p-cta p-cta--start" delay={200}>
          <a href="/demo" className="p-btn p-btn--lg">
            Ver la demo del atleta
          </a>
        </Reveal>
      </div>
      <Reveal delay={120} from={32} className="p-their__phone">
        <div className="landing-phone">
          <img
            src="/landing/entreno-520.webp"
            srcSet="/landing/entreno-520.webp 520w, /landing/entreno.webp 860w"
            sizes="300px"
            alt="Entreno en curso en la app del atleta, con cada serie y lo que levantó la vez anterior"
            width="860"
            height="1272"
            loading="lazy"
          />
        </div>
      </Reveal>
    </section>
  );
}

export default function CoachSections({ dark }: { dark: boolean }) {
  return (
    <>
      <WeekPanel />
      <WeeklyReview />
      <AthletesList dark={dark} />
      <TheirApp />
      <LandingCoaches />
    </>
  );
}
