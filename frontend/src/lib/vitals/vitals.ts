import { onCLS, onINP, onLCP, type Metric } from 'web-vitals';

/**
 * Core Web Vitals de visitas reales (punto 30 de la auditoría de rendimiento).
 *
 * Mide LCP, INP y CLS con la librería `web-vitals` en una muestra de las visitas y los manda con
 * `navigator.sendBeacon` a `POST /api/vitals`, que solo deja una línea de log por métrica
 * (`WebVitalsController`). No se guarda nada en el navegador ni se manda nada que identifique a la
 * persona: ni cuenta, ni cookie de sesión (la de refresco vive en /api/auth), ni la ruta real, solo
 * su plantilla (`/entrenador/atletas/:id`). Por eso no pide consentimiento ni cambia la CSP: va al
 * mismo origen (`connect-src 'self'`) y la librería viaja dentro del propio JS. Ver
 * docs/arquitectura.md, «Medición con usuarios reales».
 */

type Name = 'LCP' | 'INP' | 'CLS';

export type VitalsSample = {
  name: Name;
  value: number;
  rating: Metric['rating'];
  route: string;
  nav: string;
  device: 'mobile' | 'desktop';
};

/** Tras estas palabras siempre va un identificador (rutas de App.tsx). */
const PARAM_PARENTS = new Set([
  'invitacion',
  'checkin',
  'atletas',
  'alumnos',
  'programas',
  'pautas',
  'entrenos',
  'comidas',
]);
const WORD = /^[a-z][a-z-]{0,39}$/;

/**
 * La plantilla de la ruta, sin ids: `/entrenador/atletas/42/comidas/2026-12-14` pasa a
 * `/entrenador/atletas/:id/comidas/:id`. Cualquier tramo que no sea una palabra sencilla (números,
 * mayúsculas, fechas, tokens, correos) también se sustituye.
 */
export function routeTemplate(pathname: string): string {
  const segments = pathname.split('/').filter(Boolean);
  if (segments.length === 0) return '/';
  const template = segments.slice(0, 8).map((segment, index) => {
    const parent = index > 0 ? segments[index - 1] : '';
    return PARAM_PARENTS.has(parent) || !WORD.test(segment) ? ':id' : segment;
  });
  return `/${template.join('/')}`;
}

type Transport = (url: string, body: string) => void;

/** sendBeacon con texto plano: petición «simple» sin preflight, que el navegador entrega al cerrar. */
const beacon: Transport = (url, body) => {
  const blob = new Blob([body], { type: 'text/plain;charset=UTF-8' });
  if (typeof navigator.sendBeacon === 'function' && navigator.sendBeacon(url, blob)) return;
  void fetch(url, { method: 'POST', body: blob, keepalive: true, credentials: 'omit' }).catch(
    () => undefined,
  );
};

/** Junta las métricas y las manda de una vez cuando la página se oculta. */
export function createVitalsReporter(options: {
  endpoint: string;
  route: string;
  device: VitalsSample['device'];
  send?: Transport;
}) {
  const send = options.send ?? beacon;
  let queue: VitalsSample[] = [];
  return {
    record(metric: Pick<Metric, 'name' | 'value' | 'rating' | 'navigationType'>) {
      if (metric.name !== 'LCP' && metric.name !== 'INP' && metric.name !== 'CLS') return;
      queue.push({
        name: metric.name,
        value:
          metric.name === 'CLS'
            ? Math.round(metric.value * 10000) / 10000
            : Math.round(metric.value),
        rating: metric.rating,
        route: options.route,
        nav: metric.navigationType,
        device: options.device,
      });
    },
    flush() {
      if (queue.length === 0) return;
      send(options.endpoint, JSON.stringify({ metrics: queue }));
      queue = [];
    },
  };
}

/**
 * Empieza a medir esta visita; la muestra ya la ha decidido `sampling.ts` antes de descargar este
 * trozo. La ruta es la de la página en la que se abrió la app, como hacen los datos de campo de
 * Chrome: LCP es de esa carga y CLS e INP cubren la visita.
 */
export function startVitals(options: { apiBase?: string } = {}) {
  const reporter = createVitalsReporter({
    endpoint: `${options.apiBase ?? (import.meta.env.VITE_API_URL || '')}/api/vitals`,
    route: routeTemplate(window.location.pathname),
    device: window.matchMedia('(max-width: 767px)').matches ? 'mobile' : 'desktop',
  });
  const record = (metric: Metric) => {
    reporter.record(metric);
    // Lo que web-vitals da con la página ya oculta (el LCP final llega un instante después) sale ya.
    if (document.visibilityState === 'hidden') reporter.flush();
  };
  onLCP(record);
  onINP(record);
  onCLS(record);
  // Después de los avisos de web-vitals, que se apuntan antes: cuando la página se oculta ya están
  // todas las métricas finales en la cola.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') reporter.flush();
  });
  window.addEventListener('pagehide', () => reporter.flush());
}
