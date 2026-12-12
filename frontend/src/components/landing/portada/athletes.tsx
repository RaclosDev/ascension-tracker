import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Reveal, useInView } from './reveal';
import LandingLiveDemo from '../LandingLiveDemo';

// The athletes' landing: the exercise card as the app shows it, the real demo in a phone, the
// weight with its weekly average and the three daily gestures. Numbers come from the demo account.

const quiet = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

const SETS = [
  { prev: '80 × 9', kg: '80', reps: '9' },
  { prev: '80 × 9', kg: '80', reps: '9' },
  { prev: '80 × 8', kg: '82,5', reps: '8', record: 'Récord: 82,5 kg' },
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
              <span className="p-k">0{i + 1}</span>
              <div>
                <b>{p.title}</b>
                <span>{p.text}</span>
              </div>
            </li>
          ))}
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
          <span className="p-timer">24:10</span>
        </div>
        <article className="p-ex" ref={ref} aria-label="Ejercicio de ejemplo: press de banca">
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
                <span className="p-chip">+ Variante</span>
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
              <span className="p-ck" aria-label={i < done ? 'Serie hecha' : 'Serie por hacer'}>
                ✓
              </span>
              {s.record && i < done && <span className="p-sr__rec">{s.record}</span>}
            </div>
          ))}
          <div className="p-ex__add">+ Añadir serie</div>
        </article>
        <p className="p-ejemplo">Entreno de ejemplo de la demo</p>
      </Reveal>
    </section>
  );
}

function TryDemo() {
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
          Es la demo, no un vídeo: toca el móvil, apunta una serie, añade una comida o mira tu
          progreso. Nada de lo que hagas se guarda.
        </Reveal>
        <Reveal
          className="p-cta"
          delay={200}
          style={{ justifyContent: 'flex-start', marginTop: 28 }}
        >
          <a href="/demo" className="p-btn p-btn--lg">
            Abrir la demo a pantalla completa
          </a>
        </Reveal>
      </div>
      <Reveal delay={120} from={32}>
        <LandingLiveDemo />
      </Reveal>
    </section>
  );
}

// Six weeks of the demo athlete: from 83,5 kg down to 80,4 kg, heading for 78 kg on 28 Jan.
const DAYS = [
  83.5, 83.9, 83.2, 83.7, 83.3, 82.9, 83.4, 83.1, 82.7, 83.2, 82.6, 82.9, 82.3, 82.8, 82.4, 82.0,
  82.5, 81.9, 82.2, 81.6, 82.1, 81.7, 81.3, 81.9, 81.2, 81.5, 81.0, 81.4, 81.1, 81.5, 80.8, 81.2,
  80.6, 80.9, 80.5, 80.6, 80.9, 80.4, 80.5, 80.4,
];
const TOP = 84.5;
const BOTTOM = 77.5;
const SPAN = 60; // days on the axis: the goal sits at the end
const y = (kg: number) => ((TOP - kg) / (TOP - BOTTOM)) * 100;
const x = (i: number) => 6 + (i / SPAN) * 94;

function WeightChart() {
  const { line, area, last } = useMemo(() => {
    const pts: [number, number][] = [];
    for (let i = 6; i < DAYS.length; i++) {
      const avg = DAYS.slice(i - 6, i + 1).reduce((a, b) => a + b, 0) / 7;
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
        aria-label="Seis semanas de peso: baja de 83,5 a 80,4 kg y llega a 78 kg el 28 de enero"
      >
        {[84, 82, 80, 78].map((kg) => (
          <line key={kg} className="gl" x1="6" x2="100" y1={y(kg)} y2={y(kg)} />
        ))}
        <line className="goal" x1="6" x2="100" y1={y(78)} y2={y(78)} />
        {DAYS.map((kg, i) => (
          <circle key={i} className="dt" cx={x(i)} cy={y(kg)} r="0.7" />
        ))}
        <path className="area" d={area} />
        <path className="avg" d={line} />
        <path className="proj" d={`M${last[0]} ${last[1]} L100 ${y(78)}`} />
      </svg>
      {[84, 82, 80, 78].map((kg) => (
        <span key={kg} className="p-ylab" style={{ top: `${y(kg)}%` }}>
          {kg} kg
        </span>
      ))}
      <span className="p-flag" style={{ left: '100%', top: `${y(78)}%` }}>
        78 kg · 28 ene
      </span>
    </div>
  );
}

const WEEK_WEIGHTS = [
  ['L', '80,6'],
  ['M', '80,9'],
  ['X', '80,4'],
  ['J', '80,5'],
  ['V', '80,4'],
  ['S', '–'],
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
        Pésate cada mañana y olvídate del número suelto: la app saca tu media semanal y te dice a
        qué ritmo vas y cuándo llegas.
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
            {['3 nov', '10 nov', '17 nov', '24 nov', '1 dic', '8 dic', '28 ene'].map((d) => (
              <span key={d}>{d}</span>
            ))}
          </div>
        </Reveal>
        <div className="p-stack">
          <Reveal className="p-card" delay={100}>
            <div className="p-head">
              <p className="p-lbl">Peso de hoy</p>
              <span className="p-ok-pill">✓ Pesado hoy</span>
            </div>
            <p className="p-fig">
              80,4<small>KG</small>
            </p>
            <p className="p-txt">
              0,1 kg menos que el último registro. Tu media de la semana es <b>80,6 kg</b>.
            </p>
            <div className="p-wk">
              {WEEK_WEIGHTS.map(([d, kg]) => (
                <span key={d} className={d === 'V' ? 'is-today' : undefined}>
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
                Proyectado a<b>0,35 kg/sem</b>
              </span>
            </div>
            <div className="p-slider">
              <div className="p-track">
                <i style={{ '--p': '60%', '--d': '500ms' } as CSSProperties} />
              </div>
              <span className="p-knob" />
            </div>
            <div className="p-ends">
              <span>84 kg</span>
              <b>78 kg</b>
            </div>
            <p className="p-txt">
              Llevas el <b>60 %</b>. Te faltan <b>2,4 kg</b>. A este ritmo llegas el <b>28 ene</b>.
            </p>
          </Reveal>
        </div>
      </div>
      <p className="p-ejemplo">Datos de la demo</p>
    </section>
  );
}

const WEEK = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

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
      <div className="p-steps">
        <Reveal as="article" className="p-step">
          <div className="p-step__n">
            <span>1</span>
            <h3>Entrena</h3>
          </div>
          <p>Abre tu plantilla, repite el peso de la última vez y marca cada serie.</p>
          <div className="p-card">
            <p className="p-lbl">Esta semana</p>
            <p className="p-fig" style={{ fontSize: '3.2rem' }}>
              3<small>ENTRENOS</small>
            </p>
            <p className="p-txt" style={{ marginTop: 4 }}>
              Igual que la semana pasada.
            </p>
            <div className="p-days" style={{ marginTop: 'auto' }}>
              {WEEK.map((d, i) => (
                <span
                  key={d}
                  className={[i % 2 === 0 && i < 5 ? 'is-on' : '', i === 4 ? 'is-today' : '']
                    .join(' ')
                    .trim()}
                >
                  {d}
                </span>
              ))}
            </div>
          </div>
        </Reveal>
        <Reveal as="article" className="p-step" delay={100}>
          <div className="p-step__n">
            <span>2</span>
            <h3>Come</h3>
          </div>
          <p>
            Haz una foto al plato o escanea el código de barras. Las calorías y los macros se
            rellenan solos.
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
          </div>
        </Reveal>
        <Reveal as="article" className="p-step" delay={200} threshold={0.4}>
          <div className="p-step__n">
            <span>3</span>
            <h3>Pésate</h3>
          </div>
          <p>Un número al día, al levantarte. La racha te ayuda a no saltártelo.</p>
          <div className="p-card">
            <div className="p-head">
              <p className="p-lbl">Diciembre</p>
              <span className="p-pill p-pill--acc">Racha 11 días</span>
            </div>
            <div className="p-cal-head" aria-hidden="true">
              {WEEK.map((d) => (
                <span key={d}>{d}</span>
              ))}
            </div>
            <div className="p-cal">
              {/* 1 December 2026 is a Tuesday. */}
              <span className="is-blank" />
              {Array.from({ length: 21 }, (_, i) => i + 1).map((day) => (
                <span
                  key={day}
                  className={[day <= 11 ? 'is-weighed' : '', day === 11 ? 'is-today' : '']
                    .join(' ')
                    .trim()}
                  style={{ '--k': day } as CSSProperties}
                >
                  {day}
                </span>
              ))}
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

export default function AthleteSections() {
  return (
    <>
      <ExerciseShowcase />
      <TryDemo />
      <WeightShowcase />
      <ThreeGestures />
    </>
  );
}
