import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Audience } from './audience';

// The wall behind the headline: small cards like the app's, sliding slowly. For athletes they
// tell one demo week (the morning, the gym, the meals and the progress, one row each); for
// coaches, the warnings and tasks of their panel. All of it is example data.

type Card =
  | {
      kind: 'stat';
      label: string;
      value: string;
      unit?: string;
      sub?: string;
      bar?: number;
      pill?: { text: string; tone?: 'ok' | 'acc' };
      days?: boolean;
    }
  | { kind: 'set'; exercise: string; n: number; kg: string; reps: string; done: boolean }
  | {
      kind: 'athlete';
      initials: string;
      hue: string;
      name: string;
      sub: string;
      level?: 'bad' | 'warn';
      action: string;
      done?: boolean;
    };

const stat = (
  label: string,
  value: string,
  unit?: string,
  sub?: string,
  extra: Partial<Extract<Card, { kind: 'stat' }>> = {},
): Card => ({ kind: 'stat', label, value, unit, sub, ...extra });

const athlete = (
  initials: string,
  hue: string,
  name: string,
  sub: string,
  action: string,
  level?: 'bad' | 'warn',
): Card => ({
  kind: 'athlete',
  initials,
  hue,
  name,
  sub,
  action,
  level,
  done: action === 'Al día',
});

const ATHLETE: Card[][] = [
  [
    stat('Peso de hoy', '80,4', 'KG', '0,1 kg menos que ayer', {
      pill: { text: '✓ Pesado hoy', tone: 'ok' },
    }),
    stat('Récord', '82,5', 'KG', 'Press de banca · 8 reps', {
      pill: { text: 'Nuevo', tone: 'acc' },
    }),
    stat('Pasos', '11.240', undefined, 'Objetivo 10.000', { bar: 100 }),
    stat('Hoy toca', 'Empuje', undefined, 'Tu rutina de 4 días'),
    stat('Meta', '60', '%', 'Llegas el 26 ene', { bar: 60 }),
    stat('Esta semana', '3', 'ENTRENOS', undefined, { days: true }),
  ],
  [
    { kind: 'set', exercise: 'Press de Banca con Barra', n: 1, kg: '80', reps: '9', done: true },
    { kind: 'set', exercise: 'Press Militar Sentado', n: 2, kg: '52,5', reps: '9', done: true },
    stat('Descanso', '1:24', undefined, 'Te avisa al acabar', {
      bar: 54,
      pill: { text: 'En marcha', tone: 'acc' },
    }),
    { kind: 'set', exercise: 'Elevaciones Laterales', n: 3, kg: '12', reps: '12', done: false },
    stat('Desayuno', '577', 'kcal', '22 g de proteína'),
    stat('Entreno terminado', '52', 'MIN', 'Torso · 12 series'),
  ],
  [
    stat('Total del día', '1.301', '/ 2.300', 'Quedan 999 kcal', { bar: 57 }),
    stat('Comida', '724', 'kcal', '61 g de proteína'),
    stat('Proteínas', '84', '/ 165 g', 'Te faltan 81 g', { bar: 51 }),
    stat('Foto al plato', '642', 'kcal', 'Pollo con arroz · revisado'),
    stat('Hidratos', '183', '/ 250 g', 'Te faltan 67 g', { bar: 73 }),
    stat('Código de barras', '142', 'kcal', 'Yogur griego natural'),
  ],
  [
    stat('Pasos de la semana', '68.900', undefined, 'Media de 11.483 al día', { bar: 98 }),
    stat('Media semanal', '80,6', 'KG', 'Bajando 0,37 kg por semana'),
    stat('Perdido', '3,6', 'KG', 'Desde el 3 de noviembre'),
    stat('Seguimiento', '4', 'preguntas', 'Tu entrenador ha respondido', {
      pill: { text: 'Respondido', tone: 'ok' },
    }),
    stat('Sin conexión', '5', 'series', 'Se guardan y se envían al volver'),
    stat('Copia de seguridad', 'JSON', undefined, 'Tus datos, cuando quieras'),
  ],
];

const COACH: Card[][] = [
  [
    athlete(
      'CS',
      '#d9d4cc',
      'Carla Soto',
      '10 días sin registrar nada',
      'Ver su último registro',
      'bad',
    ),
    athlete('NP', '#f1d9a8', 'Nuria Prado', 'Seguimiento por responder', 'Responder'),
    stat('Por responder', '2', 'seguimientos', 'Enviados el 6 y el 7 dic'),
    athlete('LV', '#ecd2c4', 'Lucía Vega', 'Pasos al 91 % del objetivo', 'Revisar', 'warn'),
    stat('Semanas por entregar', '4', undefined, 'Semana del 14 al 20 dic', {
      pill: { text: 'Quedan 2 días' },
    }),
    athlete('EC', '#e8c0b0', 'Elena Costa', 'Peso estancado', 'Revisar el peso', 'warn'),
  ],
  [
    athlete('HR', '#c9b8a8', 'Hugo Ramos', 'Semana publicada', 'Al día'),
    stat('Atletas', '8', undefined, '5 por revisar esta semana'),
    athlete(
      'SL',
      '#cfd8e3',
      'Sergio Luna',
      'Sin seguimiento esta semana',
      'Terminar semana',
      'warn',
    ),
    stat('Programa', '4', 'semanas', 'Fuerza · 4 días · asignado a 3'),
    athlete('MG', '#d8cbb9', 'Mateo Gil', '−0,2 kg en 3 semanas', 'Al día'),
    stat('Receta', '612', 'kcal', 'Bowl de pollo · P 48 · H 66 · G 14'),
  ],
  [
    athlete('NP', '#f1d9a8', 'Nuria Prado', 'Energía 3/5 · Sueño 3/5', 'Revisar'),
    stat('Registro al día', '6', 'de 8', 'Registraron hoy', { bar: 75 }),
    athlete('PN', '#cdbfae', 'Pablo Nieto', 'Semana publicada', 'Al día'),
    stat('Esperando al atleta', '2', undefined, 'Seguimientos sin enviar'),
    athlete('CS', '#d9d4cc', 'Carla Soto', 'Atrasada 1 semana', 'Ver', 'bad'),
    stat('Peso · 3 sem.', '−1,2', 'KG', 'Nuria Prado · bajando'),
  ],
  [
    stat('Invitación', '1', 'enlace', 'Cada atleta elige qué te comparte'),
    athlete('LV', '#ecd2c4', 'Lucía Vega', 'Energía 4/5 · Sueño 4/5', 'Responder'),
    stat('Biblioteca', '24', 'ejercicios', 'Tus plantillas y recetas'),
    athlete('EC', '#e8c0b0', 'Elena Costa', 'Semana sin preparar', 'Preparar', 'warn'),
    stat('Fotos de progreso', '3', undefined, 'Recibidas esta semana'),
    athlete('HR', '#c9b8a8', 'Hugo Ramos', '+0,3 kg · fase de volumen', 'Al día'),
  ],
];

const WEEK = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

function WallCard({ card }: { card: Card }): ReactNode {
  if (card.kind === 'set')
    return (
      <article className="p-w">
        <p className="p-lbl">Serie {card.n} · en curso</p>
        <p style={{ fontWeight: 600, fontSize: '0.95rem' }}>{card.exercise}</p>
        <div className="p-wset">
          <span>{card.n}</span>
          <span>{card.kg}</span>
          <span>{card.reps}</span>
          <span className={card.done ? 'is-done' : undefined}>✓</span>
        </div>
      </article>
    );
  if (card.kind === 'athlete')
    return (
      <article className="p-w">
        <div className="p-who">
          <span className="p-av" style={{ '--h': card.hue } as CSSProperties}>
            {card.initials}
          </span>
          <div>
            <b>{card.name}</b>
            <small>Atleta</small>
          </div>
          {card.level && <span className={`p-dot${card.level === 'bad' ? ' p-dot--bad' : ''}`} />}
        </div>
        <p className="p-w__s">{card.sub}</p>
        <span className={`p-w__act${card.done ? ' p-w__act--done' : ''}`}>
          {card.done ? `✓ ${card.action}` : `${card.action} →`}
        </span>
      </article>
    );
  return (
    <article className="p-w">
      <div className="p-w__top">
        <p className="p-lbl">{card.label}</p>
        {card.pill && (
          <span className={`p-pill${card.pill.tone ? ` p-pill--${card.pill.tone}` : ''}`}>
            {card.pill.text}
          </span>
        )}
      </div>
      <p className="p-w__n">
        {card.value}
        {card.unit && <small>{card.unit}</small>}
      </p>
      {card.sub && <p className="p-w__s">{card.sub}</p>}
      {card.days && (
        <div className="p-days">
          {WEEK.map((d, i) => (
            <span
              key={d}
              className={[i === 0 || i === 2 || i === 4 ? 'is-on' : '', i === 5 ? 'is-today' : '']
                .join(' ')
                .trim()}
            >
              {d}
            </span>
          ))}
        </div>
      )}
      {card.bar !== undefined && (
        <div className="p-track">
          <i style={{ '--p': `${card.bar}%` } as CSSProperties} />
        </div>
      )}
    </article>
  );
}

const SPEEDS = ['90s', '72s', '105s', '63s'];

export default function Wall({ audience, paused }: { audience: Audience; paused: boolean }) {
  const rows = audience === 'coach' ? COACH : ATHLETE;
  const [offscreen, setOffscreen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // Out of view it stops: nobody sees it and the rows are wide layers to paint.
  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([entry]) => setOffscreen(!entry.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div
      ref={box}
      className="p-rows"
      data-paused={paused || offscreen ? '' : undefined}
      aria-hidden="true"
    >
      {rows.map((row, r) => (
        <div
          key={`${audience}-${r}`}
          className="p-row"
          data-dir={r % 2 ? 'r' : undefined}
          style={{ '--t': SPEEDS[r] } as CSSProperties}
        >
          {/* Three copies: the loop runs over a third of the row. */}
          {[0, 1, 2].flatMap((copy) =>
            row.map((card, i) => <WallCard key={`${copy}-${i}`} card={card} />),
          )}
        </div>
      ))}
    </div>
  );
}
