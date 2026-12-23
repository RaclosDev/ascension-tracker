import { useState, type ReactNode } from 'react';
import { Dumbbell, Utensils } from 'lucide-react';
import { LoadingRegion, Skeleton, SkeletonText } from '../ui/skeleton';
import { focusHeights } from './homeShape';
import '../../styles/athlete-workout.css';
import '../../styles/athlete-overview.css';

const LETTERS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

/** The cards that need the weigh-ins while they load, the figures as bars; or empty when they failed. */
function WeightCards({
  failed = false,
  retry,
  retrying = false,
}: {
  failed?: boolean;
  retry?: () => void;
  retrying?: boolean;
}) {
  const bar = (sample: string) => (failed ? '—' : <SkeletonText>{sample}</SkeletonText>);
  return (
    <>
      <section
        className="card wk-hero hv-today"
        {...(!failed && { role: 'status', 'aria-busy': true, 'aria-label': 'Cargando el peso' })}
      >
        <div className="hv-focus-head">
          <h2 className="wk-eyebrow">Peso de hoy</h2>
          {failed ? (
            <button
              type="button"
              className="hv-chip hv-chip-action"
              data-tone="accent"
              onClick={retry}
              disabled={retrying}
            >
              {retrying ? 'Reintentando…' : 'Reintentar'}
            </button>
          ) : (
            <SkeletonText as="span" className="hv-chip hv-chip-action">
              Registrar peso
            </SkeletonText>
          )}
        </div>
        <p className="wk-count">
          {bar('00,0')}
          <span>kg</span>
        </p>
        {failed ? (
          <p className="wk-compare" role="alert">
            No se han podido cargar tus pesos
          </p>
        ) : (
          <p className="wk-compare">
            <SkeletonText>−0,0 kg · media semanal 00,0 kg</SkeletonText>
          </p>
        )}
        <ol className="wk-days wk-days-figures">
          {LETTERS.map((letter) => (
            <li key={letter}>
              {letter}
              <small className="tabular-nums">–</small>
            </li>
          ))}
        </ol>
      </section>
      <section className="card wk-panel hv-goal" aria-hidden={!failed || undefined}>
        <header className="wk-panel-head">
          <h3 className="wk-title">Meta</h3>
          {failed ? (
            <span className="h-8" />
          ) : (
            <SkeletonText as="span" className="wk-note hv-pace h-8">
              Proyectado a 0,5 kg/sem
            </SkeletonText>
          )}
        </header>
        <div className="goal-track-rule" />
        <div className="goal-track-ends tabular-nums">
          <span>{bar('00 kg')}</span>
          <span>{bar('00 kg')}</span>
        </div>
        <p className="hv-sentence">{bar('00 % · faltan 0,0 kg · 0 mes')}</p>
      </section>
      <dl className="hv-tiles" aria-hidden={!failed || undefined}>
        {['Perdido', 'Racha'].map((label) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd className="tabular-nums">
              {bar('0,0')}
              <small>{label === 'Racha' ? 'días' : 'kg'}</small>
            </dd>
          </div>
        ))}
      </dl>
    </>
  );
}

function ChartCard({ failed = false }: { failed?: boolean }) {
  return (
    <section className="card wk-panel hv-chart" aria-hidden="true">
      {failed ? <div className="h-[280px]" /> : <Skeleton className="h-[280px] w-full" />}
    </section>
  );
}

/** HomeOverview without its weigh-ins: their cards keep the place, and the day itself is there. */
export function HomeWeightWait({
  failed,
  retry,
  retrying,
  children,
}: {
  failed: boolean;
  retry?: () => void;
  retrying?: boolean;
  children: ReactNode;
}) {
  if (failed)
    return (
      <>
        <WeightCards failed retry={retry} retrying={retrying} />
        {children}
        <ChartCard failed />
      </>
    );
  return (
    <>
      <WeightCards />
      {children}
      <ChartCard />
    </>
  );
}

/** HomeOverview while its data loads: the same cards, headings and rows, the figures as bars. */
export function HomeOverviewSkeleton() {
  return (
    <div className="wk hv-focus">
      <WeightCards />
      <section className="card wk-panel wk-recent" aria-hidden="true">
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
      <ChartCard />
    </div>
  );
}

/** The weight card of the training home without its weigh-ins, as tall as it was last time. */
export function FocusWeightWait({ failed, children }: { failed: boolean; children: ReactNode }) {
  const [heights] = useState(focusHeights);
  const height = heights?.main ?? 230;
  return failed ? (
    <div style={{ minHeight: height }}>{children}</div>
  ) : (
    <LoadingRegion label="Cargando el peso">
      <Skeleton className="w-full" style={{ height }} />
    </LoadingRegion>
  );
}

/** El Inicio centrado en el entreno (HomeFocus en DashboardPage) mientras llegan los datos: «Hoy» y lo de debajo. */
export function HomeFocusSkeleton() {
  const [heights] = useState(focusHeights);
  return (
    <LoadingRegion label="Cargando el inicio">
      <div className="dashboard-focus">
        <div className="dashboard-today">
          <section className="today-card" style={{ minHeight: heights?.today }}>
            <div className="card today-session">
              <header>
                <div>
                  <h3 className="today-session-name">
                    <SkeletonText>Entreno</SkeletonText>
                  </h3>
                  <p className="today-session-size">
                    <SkeletonText>4 ejercicios</SkeletonText>
                  </p>
                </div>
              </header>
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
            <Skeleton className="h-28 w-full" />
          </section>
        </div>
        <div className="dashboard-focus-main">
          <Skeleton className="w-full" style={{ height: heights?.main ?? 230 }} />
        </div>
      </div>
    </LoadingRegion>
  );
}
