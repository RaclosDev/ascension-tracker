import { Play } from 'lucide-react';
import { LoadingRegion, Skeleton, SkeletonText } from '@/components/ui/skeleton';
import { SegmentedControl } from '@/components/ui/segmented-control';
import '@/styles/athlete-workout.css';

const LETTERS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const TABS = ['Resumen', 'Historial', 'Plantillas', 'Ejercicios'].map((label, i) => ({
  label,
  value: String(i),
}));

/** Entreno's summary while it loads: the week card, the body and calendar panels, the recent list. */
export function WorkoutHomeSkeleton() {
  return (
    <LoadingRegion label="Cargando tus entrenos" className="wk">
      <section className="card wk-hero">
        <div className="wk-hero-week">
          <div className="wk-week-head">
            <div>
              <h2 className="wk-eyebrow">Esta semana</h2>
              <p className="wk-count">
                <SkeletonText>0</SkeletonText>
                <span>entrenos</span>
              </p>
              <p className="wk-compare">
                <SkeletonText>Aún sin entrenos esta semana</SkeletonText>
              </p>
            </div>
            <div className="wk-quick">
              <span className="btn btn-primary wk-quick-start">
                <Play size={16} fill="currentColor" aria-hidden />
                Empezar
              </span>
            </div>
          </div>
          <ol className="wk-days">
            {LETTERS.map((letter) => (
              <li key={letter}>
                <span>{letter}</span>
              </li>
            ))}
          </ol>
        </div>
        <dl className="wk-stats">
          {['Volumen', 'Tiempo', 'Series'].map((label) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd className="tabular-nums">
                <SkeletonText>0 kg</SkeletonText>
              </dd>
            </div>
          ))}
        </dl>
        <div className="wk-actions">
          <span className="btn btn-primary wk-start">
            <Play size={18} fill="currentColor" aria-hidden /> Empezar entrenamiento
          </span>
        </div>
      </section>
      <div className="wk-grid">
        <div className="wk-main">
          <section className="wk-body">
            <Skeleton className="card min-h-[190px]" />
            <Skeleton className="card min-h-[190px]" />
          </section>
          <section className="card wk-panel wk-activity">
            <header className="wk-panel-head">
              <h3 className="wk-title">Actividad</h3>
              <span className="wk-note">Volumen por día, dos meses</span>
            </header>
            <Skeleton className="h-[160px] w-full" />
          </section>
        </div>
        <aside className="card wk-panel wk-recent">
          <header className="wk-panel-head">
            <h3 className="wk-title">Recientes</h3>
          </header>
          <ul className="wk-recent-list">
            {[1, 2, 3].map((i) => (
              <li key={i}>
                <button type="button" className="wk-recent-item" disabled>
                  <SkeletonText as="span" className="wk-recent-when">
                    00 mes
                  </SkeletonText>
                  <span className="wk-recent-name">
                    <SkeletonText as="strong">Nombre del entreno</SkeletonText>
                    <SkeletonText as="small">Ejercicio · Ejercicio · Ejercicio</SkeletonText>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </LoadingRegion>
  );
}

/** The whole Entreno page before its catalogue and local session are ready: tabs and summary. */
export function WorkoutPageSkeleton() {
  return (
    <div className="fade-in">
      <div className="workout-page-wrapper">
        <div className="workout-tabs-row">
          {/* The real tabs, inert until the page is ready. */}
          <div inert style={{ display: 'contents' }}>
            <SegmentedControl options={TABS} value="0" onChange={() => {}} />
          </div>
          <div className="workout-tab-action" />
        </div>
        <WorkoutHomeSkeleton />
      </div>
    </div>
  );
}
