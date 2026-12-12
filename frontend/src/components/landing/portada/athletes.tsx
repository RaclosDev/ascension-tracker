import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Reveal, useInView } from './reveal';
import LandingLiveDemo from '../LandingLiveDemo';

// The athletes' landing: the exercise card as the app shows it, the real demo in a phone, the
// weight with its weekly average and the three daily gestures. Numbers come from the demo account.

const quiet = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

const SETS = [
  { prev: '80 × 9', kg: '80', reps: '9' },
  { prev: '80 × 9', kg: '80', reps: '9' },
  { prev: '80 × 8', kg: '82,5', reps: '8', record: 'Récord con 8 reps: 82,5 kg' },
];
const POINTS = [
  {
    title: 'Lo de la última vez, debajo',
    text: 'Cada serie te enseña cuánto levantaste la vez anterior. Solo tienes que superarlo.',
  },
  {
    title: 'Marcas y descansas',
    text: 'Al marcar la serie arranca el descanso, y el móvil te avisa cuando toca la siguiente.',
  },
  {
    title: 'El récord, al momento',
    text: 'Si levantas más que nunca, te lo dice en la misma serie.',
  },
];

/** The sets tick themselves off one by one, with the rest running between them. */
function useSetsPlayback(start: boolean) {
  const [done, setDone] = useState(() => (quiet() ? SETS.length : 0));
  const [rest, setRest] = useState<number | null>(null);
  useEffect(() => {
    if (!start || done >= SETS.length) return;
    if (rest === null) {
      const t = window.setTimeout(
        () => {
          setDone((d) => d + 1);
          if (done + 1 < SETS.length) setRest(90);
        },
        done === 0 ? 700 : 0,
      );
      return () => window.clearTimeout(t);
    }
    if (rest <= 87) {
      setRest(null);
      return;
    }
    const t = window.setTimeout(() => setRest((r) => (r === null ? r : r - 1)), 450);
    return () => window.clearTimeout(t);
  }, [start, done, rest]);
  return { done, rest };
}

function ExerciseShowcase() {
  const [ref, inView] = useInView<HTMLElement>(0.5);
  const { done, rest } = useSetsPlayback(inView);
  const active = done === 0 ? -1 : done >= SETS.length ? 2 : rest !== null ? 1 : 0;
  return (
    <section className="p-sec p-wrap p-ex-sec" aria-labelledby="p-ex-title">
      <div>
        <Reveal as="p" className="p-eyebrow">
          En el gimnasio
        </Reveal>
        <Reveal as="h2" id="p-ex-title" className="p-display p-h2" delay={80}>
          Cada serie,
          <br />
          <em>con memoria.</em>
        </Reveal>
        <ol className="p-points">
          {POINTS.map((p, i) => (
            <li key={p.title} className={active === i ? 'is-on' : undefined}>
              <span className="p-k" aria-hidden="true">
                0{i + 1}
              </span>
              <div>
                <b>{p.title}</b>
                <span>{p.text}</span>
              </div>
            </li>
          ))}
          <li>
            <span className="p-k" aria-hidden="true">
              04
            </span>
            <div>
              <b>Si compites</b>
              <span>
                RPE en cada serie, 1RM estimado de sentadilla, banca y peso muerto y tus
                competiciones con sus nueve intentos.
              </span>
            </div>
          </li>
        </ol>
      </div>
      <Reveal delay={120} from={32}>
        <div className="p-session__head">
          <div>
            <p>
              <b>En curso</b> · {done}/12 series
            </p>
            <h3>Empuje</h3>
          </div>
          <span className="p-timer">
            <span className="sr-only">Tiempo de entreno: </span>24:10
          </span>
        </div>
        <article
          className="p-ex"
          ref={ref}
          role="img"
          aria-label="Ejercicio de ejemplo: press de banca, tres series de 80 kg por 9, 80 por 9 y 82,5 por 8, cada una con lo de la última vez debajo. La última es un récord con 8 repeticiones."
        >
          <div className="p-ex__h">
            <div className="p-ex__pic" aria-hidden="true">
              <svg
                width="34"
                height="34"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              >
                <path d="M3 12h18M6 8v8M18 8v8M3.5 10v4M20.5 10v4" />
              </svg>
            </div>
            <div>
              <h4>Press de Banca con Barra</h4>
              <div className="p-ex__chips">
                <span className={`p-chip${rest !== null ? ' is-running' : ''}`}>
                  ⏱{' '}
                  {rest !== null
                    ? `${Math.floor(rest / 60)}:${String(rest % 60).padStart(2, '0')}`
                    : '1m 30s'}
                </span>
              </div>
            </div>
            <span className="p-ex__more" aria-hidden="true">
              ⋮
            </span>
          </div>
          <div className="p-cols" aria-hidden="true">
            <span>#</span>
            <span>Kg</span>
            <span>Reps</span>
            <span />
          </div>
          {SETS.map((s, i) => (
            <div key={i} className={`p-sr${i < done ? ' is-done' : ''}`}>
              <div className="p-sr__n">
                <b>{i + 1}</b>
                <small>{s.prev}</small>
              </div>
              <span className="p-inp">{s.kg}</span>
              <span className="p-inp">{s.reps}</span>
              <span className="p-ck">✓</span>
              {s.record && i < done && <span className="p-sr__rec">{s.record}</span>}
            </div>
          ))}
          <div className="p-ex__add">+ Añadir serie</div>
        </article>
        <p className="p-ejemplo">
          Entreno de ejemplo de la demo · 1RM estimado de banca con este 82,5 × 8: unos 104 kg
        </p>
      </Reveal>
    </section>
  );
}

function TryDemo() {
  // Below 760 px the phone is left out: the button opens the demo at full screen.
  const [wide] = useState(() => window.matchMedia('(min-width: 761px)').matches);
  return (
    <section id="pruebalo" className="p-sec p-wrap p-try" aria-labelledby="p-try-title">
      <div>
        <Reveal as="p" className="p-eyebrow">
          Pruébalo
        </Reveal>
        <Reveal as="h2" id="p-try-title" className="p-display p-h2" delay={80}>
          La app de verdad,
          <br />
          <em>sin registrarte.</em>
        </Reveal>
        <Reveal as="p" className="p-lead" delay={140}>
          Es la demo, no un vídeo: ábrela, apunta una serie, añade una comida o mira tu progreso.
          Nada de lo que hagas se guarda.
        </Reveal>
        <Reveal
          className="p-cta"
          delay={200}
          style={{ justifyContent: 'flex-start', marginTop: 28 }}
        >
          {wide ? (
            <a href="/demo" className="p-textlink">
              O ábrela a pantalla completa
            </a>
          ) : (
            <a href="/demo" className="p-btn p-btn--lg">
              Abrir la demo a pantalla completa
            </a>
          )}
        </Reveal>
      </div>
      {wide && (
        <Reveal delay={120} from={32}>
          <LandingLiveDemo />
        </Reveal>
      )}
    </section>
  );
}

// Six weeks of the demo athlete: from 84 kg down to 80,4 kg, heading for 78 kg (the demo's own figures).
// null: days without a weigh-in (4 and 6 December, as in the calendar below).
// prettier-ignore
const DAYS: (number | null)[] = [
  84.0, 83.9, 83.6, 83.7, 83.3, 82.9, 83.4, 83.1, 82.7, 83.2, 82.6, 82.9, 82.3, 82.8, 82.4, 82.0,
  82.5, 81.9, 82.2, 81.6, 82.1, 81.7, 81.3, 81.9, 81.2, 81.5, 81.0, 81.4, 81.1, 81.5, 80.8, null,
  80.8, null, 80.6, 80.6, 80.9, 80.4, 80.5, 80.4,
];
// Each date under its own day (days since 3 November).
const AXIS: [string, number][] = [
  ['3 nov', 0],
  ['17 nov', 14],
  ['1 dic', 28],
  ['15 dic', 42],
  ['29 dic', 56],
  ['12 ene', 70],
  ['26 ene', 84],
];
const TOP = 84.5;
const BOTTOM = 77.5;
const SPAN = 84; // days on the axis, 3 Nov to 26 Jan: the goal sits at the end
const y = (kg: number) => ((TOP - kg) / (TOP - BOTTOM)) * 100;
const x = (i: number) => 6 + (i / SPAN) * 94;

function WeightChart() {
  const { line, area, last } = useMemo(() => {
    const pts: [number, number][] = [];
    for (let i = 6; i < DAYS.length; i++) {
      const week = DAYS.slice(i - 6, i + 1).filter((kg): kg is number => kg !== null);
      const avg = week.reduce((a, b) => a + b, 0) / week.length;
      pts.push([x(i), y(avg)]);
    }
    const d = pts.map((p, k) => `${k ? 'L' : 'M'}${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join(' ');
    const end = pts[pts.length - 1];
    return { line: d, area: `${d} L${end[0]} 100 L${pts[0][0]} 100 Z`, last: end };
  }, []);
  return (
    <div className="p-plot">
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        role="img"
        aria-label="Seis semanas de peso: baja de 84 a 80,4 kg y llega a 78 kg el 26 de enero"
      >
        {[84, 82, 80, 78].map((kg) => (
          <line key={kg} className="gl" x1="6" x2="100" y1={y(kg)} y2={y(kg)} />
        ))}
        <line className="goal" x1="6" x2="100" y1={y(78)} y2={y(78)} />
        {DAYS.map((kg, i) =>
          kg === null ? null : <circle key={i} className="dt" cx={x(i)} cy={y(kg)} r="0.7" />,
        )}
        <path className="area" d={area} />
        <path className="avg" d={line} />
        <path className="proj" d={`M${last[0]} ${last[1]} L100 ${y(78)}`} />
      </svg>
      {[84, 82, 80, 78].map((kg) => (
        <span key={kg} className="p-ylab" style={{ top: `${y(kg)}%` }} aria-hidden="true">
          {kg} kg
        </span>
      ))}
      <span className="p-flag" style={{ left: '100%', top: `${y(78)}%` }} aria-hidden="true">
        78 kg · 26 ene
      </span>
    </div>
  );
}

// The demo's week on Saturday 12 December, the day its still (dashboard.webp) was taken.
const WEEK_WEIGHTS = [
  ['L', '80,6'],
  ['M', '80,6'],
  ['X', '80,9'],
  ['J', '80,4'],
  ['V', '80,5'],
  ['S', '80,4'],
  ['D', '–'],
];

function WeightShowcase() {
  return (
    <section className="p-sec p-wrap" aria-labelledby="p-weight-title">
      <Reveal as="p" className="p-eyebrow">
        Peso
      </Reveal>
      <Reveal as="h2" id="p-weight-title" className="p-display p-h2" delay={80}>
        El día a día baila.
        <br />
        <em>La semana no miente.</em>
      </Reveal>
      <Reveal as="p" className="p-lead" delay={140}>
        Pésate cuando te venga bien, mejor al levantarte, y olvídate del número suelto: la app saca
        tu media semanal y te dice a qué ritmo vas y cuándo llegas.
      </Reveal>
      <div className="p-weight">
        <Reveal className="p-card p-chart" threshold={0.35}>
          <div className="p-head">
            <p className="p-ttl">Evolución</p>
            <div className="p-legend" aria-hidden="true">
              <span>
                <i className="is-day" />
                Cada día
              </span>
              <span>
                <i />
                Media de 7 días
              </span>
              <span>
                <i className="is-goal" />
                Meta
              </span>
            </div>
          </div>
          <WeightChart />
          <div className="p-xax" aria-hidden="true">
            {AXIS.map(([d, day]) => (
              <span key={d} style={{ left: `${x(day)}%` }}>
                {d}
              </span>
            ))}
          </div>
        </Reveal>
        <div className="p-stack">
          <Reveal className="p-card" delay={100}>
            <div className="p-head">
              <p className="p-lbl">Peso de hoy</p>
              <span className="p-ok-pill">
                <span aria-hidden="true">✓ </span>Pesado hoy
              </span>
            </div>
            <p className="p-fig">
              80,4 <small>KG</small>
            </p>
            <p className="p-txt">
              0,1 kg menos que el último registro. Tu media de la semana es <b>80,6 kg</b>.
            </p>
            <div
              className="p-wk"
              role="img"
              aria-label="Esta semana: 80,6, 80,6, 80,9, 80,4, 80,5 y 80,4 kg de lunes a sábado"
            >
              {WEEK_WEIGHTS.map(([d, kg]) => (
                <span key={d} className={d === 'S' ? 'is-today' : undefined}>
                  {d}
                  <b>{kg}</b>
                </span>
              ))}
            </div>
          </Reveal>
          <Reveal className="p-card" delay={180}>
            <div className="p-head">
              <p className="p-ttl">Meta</p>
              <span className="p-rate">
                Proyectado a <b>0,37 kg/sem</b>
              </span>
            </div>
            <div className="p-slider">
              <div className="p-track">
                <i style={{ '--p': '60%', '--d': '500ms' } as CSSProperties} />
              </div>
              <span className="p-knob" />
            </div>
            <div className="p-ends" aria-hidden="true">
              <span>84 kg</span>
              <b>78 kg</b>
            </div>
            <p className="p-txt">
              Llevas el <b>60 %</b>. Te faltan <b>2,4 kg</b>. A este ritmo llegas el <b>26 ene</b>.
            </p>
          </Reveal>
        </div>
      </div>
      <p className="p-ejemplo">Datos de la demo</p>
    </section>
  );
}

const WEEK = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const WEIGHED = new Set([1, 2, 3, 5, 7, 8, 9, 10, 11, 12]);

function ThreeGestures() {
  return (
    <section className="p-sec p-wrap" aria-labelledby="p-steps-title">
      <Reveal as="p" className="p-eyebrow">
        Tu día
      </Reveal>
      <Reveal as="h2" id="p-steps-title" className="p-display p-h2" delay={80}>
        Tres gestos.
        <br />
        <em>Ni uno más.</em>
      </Reveal>
      <Reveal as="p" className="p-lead" delay={140}>
        Aunque acabes de empezar: no necesitas saber de rutinas ni de macros para apuntar tu día.
      </Reveal>
      <div className="p-steps">
        <Reveal as="article" className="p-step">
          <div className="p-step__n">
            <span aria-hidden="true">1</span>
            <h3>Entrena</h3>
          </div>
          <p>
            Abre la sesión que te toca, tuya o de tu entrenador, o un entreno libre. Ves lo que
            levantaste la última vez y marcas cada serie.
          </p>
          <div className="p-card">
            <p className="p-lbl">Esta semana</p>
            <p className="p-fig" style={{ fontSize: '3.2rem' }}>
              3 <small>ENTRENOS</small>
            </p>
            <p className="p-txt" style={{ marginTop: 4 }}>
              Igual que la semana pasada.
            </p>
            <div
              className="p-days"
              role="img"
              aria-label="Entrenó el lunes, el miércoles y el viernes; hoy es sábado"
            >
              {WEEK.map((d, i) => (
                <span
                  key={d}
                  className={[i % 2 === 0 && i < 5 ? 'is-on' : '', i === 5 ? 'is-today' : '']
                    .join(' ')
                    .trim()}
                >
                  {d}
                </span>
              ))}
            </div>
            <ul className="p-sessions">
              {[
                ['L', 'Pierna', '48 min'],
                ['X', 'Tirón', '55 min'],
                ['V', 'Torso', '52 min'],
              ].map(([d, name, time]) => (
                <li key={d}>
                  <span>{d}</span>
                  <b>{name}</b>
                  <em>{time}</em>
                </li>
              ))}
            </ul>
          </div>
        </Reveal>
        <Reveal as="article" className="p-step" delay={100}>
          <div className="p-step__n">
            <span aria-hidden="true">2</span>
            <h3>Come</h3>
          </div>
          <p>
            Haz una foto al plato o escanea el código de barras: la app propone calorías y macros, y
            tú los revisas antes de guardar.
          </p>
          <div className="p-card">
            <p className="p-lbl">Total del día</p>
            <div className="p-kcal">
              <b>1.301</b>
              <span>/ 2.300 kcal</span>
              <em>57 %</em>
            </div>
            <div className="p-track" style={{ marginTop: 10 }}>
              <i style={{ '--p': '57%' } as CSSProperties} />
            </div>
            <div className="p-mac">
              {[
                ['Proteínas', '84 / 165 g', '51%', undefined, '450ms'],
                ['Hidratos', '183 / 250 g', '73%', 'var(--p-carb)', '550ms'],
                ['Grasas', '25 / 72 g', '35%', 'var(--p-fat)', '650ms'],
              ].map(([name, value, p, c, d]) => (
                <div key={name}>
                  <p>
                    {name}
                    <b>{value}</b>
                  </p>
                  <div className="p-track">
                    <i style={{ '--p': p, '--c': c, '--d': d } as CSSProperties} />
                  </div>
                </div>
              ))}
            </div>
            <ul className="p-meals">
              <li>
                <span>Foto al plato</span>
                <b>Pollo con arroz</b>
                <em>642 kcal · revisado</em>
              </li>
              <li>
                <span>Código de barras</span>
                <b>Yogur griego natural</b>
                <em>142 kcal</em>
              </li>
            </ul>
          </div>
        </Reveal>
        <Reveal as="article" className="p-step" delay={200} threshold={0.4}>
          <div className="p-step__n">
            <span aria-hidden="true">3</span>
            <h3>Pésate</h3>
          </div>
          <p>
            Cuando te venga bien, mejor al levantarte. Si un día no puedes, la media semanal lo
            absorbe.
          </p>
          <div className="p-card">
            <div className="p-head">
              <p className="p-lbl">Diciembre</p>
              <span className="p-pill p-pill--acc">Media semanal 80,6 kg</span>
            </div>
            <div className="p-cal-head" aria-hidden="true">
              {WEEK.map((d) => (
                <span key={d}>{d}</span>
              ))}
            </div>
            <div
              className="p-cal"
              role="img"
              aria-label="Diciembre: se pesó 10 de los 12 primeros días"
            >
              {/* 1 December 2026 is a Tuesday. */}
              <span className="is-blank" />
              {Array.from({ length: 21 }, (_, i) => i + 1).map((day) => (
                <span
                  key={day}
                  className={[WEIGHED.has(day) ? 'is-weighed' : '', day === 12 ? 'is-today' : '']
                    .join(' ')
                    .trim()}
                  style={{ '--k': day } as CSSProperties}
                >
                  {day}
                </span>
              ))}
            </div>
            <p className="p-cal-key" aria-hidden="true">
              <i /> Día pesado <i className="is-today" /> Hoy
            </p>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

// What a sceptic asks before moving over: every line is something the app does today.
const FACTS: [string, string][] = [
  ['Sin anuncios', 'No vendemos tus datos ni los usamos para publicidad.'],
  [
    'Código abierto',
    'El código está publicado en GitHub. Si el proyecto se parase, tu copia y el código siguen siendo tuyos.',
  ],
  ['¿De qué vive?', 'Los entrenadores tienen planes de pago. La app del atleta es gratis.'],
  [
    'Te los llevas',
    'Descargas una copia de todo y la restauras cuando quieras, o borras tu cuenta con todos tus datos.',
  ],
  [
    '¿Vienes de Hevy?',
    'Si entrenabas con Hevy, otra app de entreno, te traes tus sesiones y no empiezas de cero.',
  ],
  [
    'Sin cobertura',
    'El entreno en curso se guarda en el móvil y se sube cuando vuelve la conexión.',
  ],
  ['La foto, revisada', 'La app estima el plato y tú lo corriges antes de guardar.'],
  [
    'Con tu entrenador',
    'Si tienes uno, le compartes solo lo que elijas: entrenos, comidas, peso o pasos.',
  ],
];

function YourData() {
  return (
    <section id="sin-trampa" className="p-sec p-wrap" aria-labelledby="p-data-title">
      <Reveal as="p" className="p-eyebrow">
        Sin trampa
      </Reveal>
      <Reveal as="h2" id="p-data-title" className="p-display p-h2" delay={80}>
        Tus datos son tuyos.
        <br />
        <em>Y te los llevas.</em>
      </Reveal>
      <Reveal as="ul" className="p-facts" delay={140}>
        {FACTS.map(([title, text]) => (
          <li key={title}>
            <h3>{title}</h3>
            <p>{text}</p>
          </li>
        ))}
      </Reveal>
      <div className="p-cta p-cta--start">
        <a href="https://github.com/RaclosDev/ascension-tracker" className="p-btn p-btn--lg">
          Ver el código en GitHub
        </a>
        <a href="/privacidad" className="p-btn p-btn--lg">
          Leer la privacidad
        </a>
      </div>
    </section>
  );
}

export default function AthleteSections() {
  return (
    <>
      <ThreeGestures />
      <ExerciseShowcase />
      <WeightShowcase />
      <YourData />
      <TryDemo />
    </>
  );
}
