import { useState } from 'react';
import { Dumbbell, Utensils } from 'lucide-react';
import { LoadingRegion, Skeleton, SkeletonText } from '../ui/skeleton';
import { focusHeights } from './homeShape';
import '../../styles/athlete-workout.css';
import '../../styles/athlete-overview.css';

const LETTERS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

/** HomeOverview while its data loads: the same cards, headings and rows, the figures as bars. */
export function HomeOverviewSkeleton() {
  return (
    <LoadingRegion label="Cargando el inicio" className="wk hv-focus">
      <section className="card wk-hero hv-today">
        <div className="hv-focus-head">
          <h2 className="wk-eyebrow">Peso de hoy</h2>
          <SkeletonText as="span" className="hv-chip">
            Registrar peso
          </SkeletonText>
        </div>
        <p className="wk-count">
          <SkeletonText>00,0</SkeletonText>
          <span>kg</span>
        </p>
        <p className="wk-compare">
          <SkeletonText>
            Hoy todavía no te has pesado. Tu media de la semana es 00,0 kg.
          </SkeletonText>
        </p>
        <ol className="wk-days wk-days-figures">
          {LETTERS.map((letter) => (
            <li key={letter}>
              {letter}
              <small className="tabular-nums">–</small>
            </li>
          ))}
        </ol>
      </section>
      <section className="card wk-panel hv-goal">
        <header className="wk-panel-head">
          <h3 className="wk-title">Meta</h3>
          <SkeletonText as="span" className="wk-note hv-pace">
            Proyectado a 0,5 kg/sem
          </SkeletonText>
        </header>
        <div className="goal-track-rule" />
        <div className="goal-track-ends tabular-nums">
          <SkeletonText as="span">00 kg</SkeletonText>
          <SkeletonText as="span">00 kg</SkeletonText>
        </div>
        <p className="hv-sentence">
          <SkeletonText>
            Llevas el 00 %. Te faltan 0,0 kg. A este ritmo llegas el 0 mes.
          </SkeletonText>
        </p>
      </section>
      <dl className="hv-tiles">
        {['Perdido', 'Racha'].map((label) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd className="tabular-nums">
              <SkeletonText>0,0</SkeletonText>
              <small>{label === 'Racha' ? 'días' : 'kg'}</small>
            </dd>
          </div>
        ))}
      </dl>
      <section className="card wk-panel wk-recent">
        <header className="wk-panel-head">
          <h3 className="wk-title">Hoy</h3>
        </header>
        <ul className="hv-rows">
          {[
            { icon: Utensils, label: 'Comidas', action: 'Anotar' },
            { icon: Dumbbell, label: 'Entreno', action: 'Entrenar' },
          ].map(({ icon: Icon, label, action }) => (
            <li key={label}>
              <Icon size={18} aria-hidden="true" />
              <div className="hv-row-main">
                <span className="hv-row-label">{label}</span>
                <span className="hv-row-figure tabular-nums">
                  <SkeletonText>0000</SkeletonText>
                </span>
              </div>
              <SkeletonText as="span" className="btn btn-secondary">
                {action}
              </SkeletonText>
            </li>
          ))}
        </ul>
      </section>
      <section className="card wk-panel hv-chart">
        <Skeleton className="h-[280px] w-full" />
      </section>
    </LoadingRegion>
  );
}

/** El Inicio centrado en el entreno (HomeFocus en DashboardPage) mientras llegan los datos: «Hoy» y lo de debajo. */
export function HomeFocusSkeleton() {
  const [heights] = useState(focusHeights);
  return (
    <LoadingRegion label="Cargando el inicio">
      {!!heights?.goal && <div style={{ height: heights.goal }} />}
      <div className="dashboard-focus">
        <div className="dashboard-today">
          <section
            className="card today-card p-4 mb-5"
            style={{ height: heights?.today, overflow: 'hidden' }}
          >
            <h2 className="m-0 text-xs font-bold">Hoy</h2>
            <ul className="today-list m-0 list-none p-0">
              {['Sin sesión programada', 'Comidas', 'Seguimiento'].map((title) => (
                <li key={title} className="today-row flex items-center gap-3 py-3">
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="m-0 font-semibold leading-snug">
                      <SkeletonText>{title}</SkeletonText>
                    </p>
                    <p className="m-0 text-xs">
                      <SkeletonText>Lo que llevas hoy</SkeletonText>
                    </p>
                  </div>
                  <Skeleton className="h-11 w-[74px]" />
                </li>
              ))}
            </ul>
          </section>
        </div>
        <div className="dashboard-focus-main">
          <Skeleton className="w-full" style={{ height: heights?.main ?? 230 }} />
        </div>
      </div>
    </LoadingRegion>
  );
}
