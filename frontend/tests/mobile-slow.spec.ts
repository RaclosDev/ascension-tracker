import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

/**
 * Móvil lento sobre el build de producción (punto 31 de la auditoría de rendimiento de diciembre de
 * 2026). Mismo freno que la auditoría: CPU ×4 y red de 1,6 Mbps con 150 ms (4G lenta), 390×844 y sin
 * service worker. Si el LCP o el JS de una página se pasan del presupuesto, la CI falla.
 *
 * Los presupuestos llevan margen sobre lo medido: un runner de GitHub es más lento y más irregular que
 * un PC. Medido el 14-dic-2026 en local (tres pasadas, build de abc086b7 con la medición incluida):
 * `/` 2,5-3,1 s y `/login` 2,5-2,6 s de LCP, y 228,5 KB de JS en gzip (15 archivos) en las dos. La
 * auditoría dio 2,9 s para `/login` con Google Fonts y el script de Google, que aquí se cortan: la
 * prueba mide lo que sale de este repositorio y no depende de terceros. El JS no depende del runner, así
 * que su margen es menor. Bajarlos cuando mejore la carga; subirlos solo con una razón en el commit.
 */
const BUDGETS: Record<string, { lcpMs: number; jsGzipKb: number }> = {
  '/': { lcpMs: 4500, jsGzipKb: 270 },
  '/login': { lcpMs: 4000, jsGzipKb: 270 },
};

const DIST = path.resolve(import.meta.dirname, '../dist');
/** La CI construye con VITE_VITALS_SAMPLE_RATE=1: entonces también se comprueba que llega la medición. */
const VITALS_ALWAYS = process.env.VITE_VITALS_SAMPLE_RATE === '1';

async function throttle(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
}

/** Sin sesión: la API contesta al instante lo mínimo y los terceros no cuentan. */
async function isolate(page: Page, beacons: string[]) {
  await page.route(
    (url) => url.hostname !== 'localhost' && url.hostname !== '127.0.0.1',
    (route) => route.abort(),
  );
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/vitals') {
      beacons.push(route.request().postData() ?? '');
      return route.fulfill({ status: 204 });
    }
    if (url.pathname.startsWith('/api/auth/refresh'))
      return route.fulfill({ status: 401, json: {} });
    if (url.pathname.startsWith('/api/auth/config'))
      return route.fulfill({ json: { googleClientId: '' } });
    return route.fulfill({ status: 404, json: {} });
  });
}

/** Tamaño en gzip de un archivo del build, que es lo que viajaría comprimido. */
function gzipKb(file: string) {
  return gzipSync(readFileSync(path.join(DIST, file)), { level: 9 }).length / 1024;
}

for (const [route, budget] of Object.entries(BUDGETS)) {
  test(`${route} en un móvil lento cumple el presupuesto de LCP y JS`, async ({ page }) => {
    const beacons: string[] = [];
    const scripts = new Set<string>();
    page.on('response', (response) => {
      const url = new URL(response.url());
      if (url.port === '4174' && url.pathname.endsWith('.js')) scripts.add(url.pathname);
    });
    await page.addInitScript(() => {
      const state = window as unknown as { __lcp: number };
      state.__lcp = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) state.__lcp = entry.startTime;
      }).observe({ type: 'largest-contentful-paint', buffered: true });
    });
    await isolate(page, beacons);
    await throttle(page);

    await page.goto(route, { waitUntil: 'load', timeout: 60_000 });
    await page.waitForLoadState('networkidle', { timeout: 60_000 });
    // El LCP puede cambiar mientras la página termina de pintar; un segundo de margen basta.
    await page.waitForTimeout(1000);
    const lcpMs = await page.evaluate(() => (window as unknown as { __lcp: number }).__lcp);
    const jsKb = [...scripts].reduce((total, file) => total + gzipKb(file), 0);

    console.log(
      `${route}: LCP ${Math.round(lcpMs)} ms (presupuesto ${budget.lcpMs}), ` +
        `JS ${jsKb.toFixed(1)} KB gzip en ${scripts.size} archivos (presupuesto ${budget.jsGzipKb})`,
    );
    expect(lcpMs, 'hay un LCP medido').toBeGreaterThan(0);
    expect(lcpMs, `LCP de ${route}`).toBeLessThanOrEqual(budget.lcpMs);
    expect(jsKb, `JS de ${route} (KB en gzip)`).toBeLessThanOrEqual(budget.jsGzipKb);

    if (VITALS_ALWAYS) {
      // Una tecla de verdad cierra el LCP (web-vitals solo atiende eventos de confianza) y al ocultar la
      // página la app lo manda por sendBeacon, sin datos personales.
      await page.keyboard.press('Shift');
      await page.waitForTimeout(1500);
      await page.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      const sent = () =>
        beacons.flatMap(
          (body) => (JSON.parse(body) as { metrics: { name: string; route: string }[] }).metrics,
        );
      await expect.poll(sent).toContainEqual(expect.objectContaining({ name: 'LCP', route }));
    }
  });
}
