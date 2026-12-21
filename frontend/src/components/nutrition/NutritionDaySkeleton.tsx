import { LoadingRegion, Skeleton, SkeletonText } from '../ui/skeleton';
import { DayNav } from './MacroSummaryHeader';

/** Las cuatro comidas de serie: tantas filas, y con los mismos huecos, como las que llegarán. */
const MEALS = ['Desayuno', 'Comida', 'Cena', 'Snacks'];

/** El día mientras carga: la fecha ya se puede cambiar; las cifras y las comidas ocupan su sitio. */
export function NutritionDaySkeleton({
  date,
  onDateChange,
}: {
  date: string;
  onDateChange: (date: string) => void;
}) {
  return (
    <div className="nutri-layout">
      <aside className="nutri-aside">
        <section className="card day-totals" aria-label="Total del día">
          <DayNav date={date} onDateChange={onDateChange} />
          <LoadingRegion label="Cargando el día">
            <div className="day-totals-row">
              <p className="day-totals-kcal">
                <SkeletonText>1.234 / 2.345 kcal</SkeletonText>
              </p>
              <span className="day-totals-pct">
                <SkeletonText>50 %</SkeletonText>
              </span>
            </div>
            <div className="macro-bar macro-bar-lg" />
            <p className="day-totals-left">
              <SkeletonText>Quedan 1.234 kcal</SkeletonText>
            </p>
            <Skeleton className="day-totals-add h-11 rounded-lg" />
            <dl className="day-macros">
              {['Proteínas', 'Hidratos', 'Grasas'].map((name) => (
                <div key={name} className="day-macro">
                  <dt>
                    <SkeletonText>{name}</SkeletonText>
                  </dt>
                  <dd>
                    <SkeletonText>120 / 180 g</SkeletonText>
                  </dd>
                  <div className="macro-bar" />
                </div>
              ))}
            </dl>
          </LoadingRegion>
        </section>
      </aside>
      <div className="nutri-main" aria-hidden="true">
        <div className="nutrition-meals-grid">
          {MEALS.map((name) => (
            <div key={name} className="card meal-group">
              <div className="flex items-center justify-between min-h-11 mb-1">
                <SkeletonText className="text-[1.1rem] font-semibold">{name} · · ·</SkeletonText>
                <div className="flex gap-2">
                  <Skeleton className="h-11 w-11 rounded-xl" />
                  <Skeleton className="h-11 w-11 rounded-xl" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
