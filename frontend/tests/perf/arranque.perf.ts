import { writeFileSync } from 'node:fs';
import { test, expect, type Locator, type Page } from '@playwright/test';
import { setupAuthMocks } from '../helpers/auth';
import { coachSettings } from '../helpers/coachSettings';

/**
 * Mide el arranque como en la auditoría de rendimiento: móvil lento (CPU ×4, 1,6 Mbps y 150 ms)
 * y una API que tarda 200 ms en cada respuesta. Cuenta las tandas encadenadas de peticiones a la
 * API, el momento del primer dato en pantalla y las peticiones repetidas.
 */

const API_DELAY_MS = 200;
const RUNS = Number(process.env.PERF_RUNS ?? 3);

interface Call {
  method: string;
  url: string;
  start: number;
  end: number;
}

async function slowDevice(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
}

/** Lo que nadie más contesta: una lista vacía, como hacen los tests del entrenador. */
async function fallbackApi(page: Page) {
  await page.route('**/api/**', (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({ json: [] })
      : route.fulfill({ status: 200, json: {} }),
  );
  await page.route(/^https?:\/\/(?!localhost)/, (route) => route.abort());
}

/** Registrado el último, corre el primero: retrasa toda la API y deja contestar a los mocks. */
async function delayApi(page: Page) {
  await page.route('**/api/**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, API_DELAY_MS));
    await route.fallback();
  });
}

function record(page: Page) {
  const calls = new Map<object, Call>();
  let t0 = Date.now();
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (!url.pathname.startsWith('/api/')) return;
    calls.set(request, {
      method: request.method(),
      url: url.pathname + url.search,
      start: Date.now() - t0,
      end: Number.NaN,
    });
  });
  const done = (request: object) => {
    const call = calls.get(request);
    if (call && Number.isNaN(call.end)) call.end = Date.now() - t0;
  };
  page.on('requestfinished', done);
  page.on('requestfailed', done);
  return {
    start: () => {
      calls.clear();
      t0 = Date.now();
    },
    now: () => Date.now() - t0,
    calls: () => [...calls.values()].sort((a, b) => a.start - b.start),
  };
}

/** Tanda de una petición = 1 + la mayor tanda de las que ya habían vuelto cuando salió. */
function waves(calls: Call[]) {
  const depth: number[] = [];
  calls.forEach((call, i) => {
    let max = 0;
    calls.forEach((other, j) => {
      if (j !== i && other.end <= call.start && depth[j] !== undefined)
        max = Math.max(max, depth[j]);
    });
    depth[i] = max + 1;
  });
  return { depth, count: Math.max(0, ...depth) };
}

function duplicates(calls: Call[]) {
  const seen = new Map<string, number>();
  for (const call of calls) {
    if (call.method !== 'GET') continue;
    seen.set(call.url, (seen.get(call.url) ?? 0) + 1);
  }
  return [...seen.entries()].filter(([, n]) => n > 1).map(([url, n]) => `${url} ×${n}`);
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

const results: Record<string, unknown> = {};

async function measure(
  name: string,
  page: Page,
  path: string,
  marker: (page: Page) => Locator,
): Promise<void> {
  await slowDevice(page);
  await delayApi(page);
  const rec = record(page);
  const runs: { firstData: number; lastResponse: number; waves: number; calls: Call[] }[] = [];
  for (let run = 0; run < RUNS; run++) {
    await page.goto('about:blank');
    rec.start();
    await page.goto(path);
    await expect(marker(page)).toBeVisible({ timeout: 60_000 });
    const firstData = rec.now();
    await page.waitForLoadState('networkidle');
    const calls = rec.calls();
    runs.push({
      firstData,
      lastResponse: Math.max(...calls.map((c) => c.end)),
      waves: waves(calls).count,
      calls,
    });
  }
  const last = runs[runs.length - 1];
  const { depth } = waves(last.calls);
  const summary = {
    tandas: median(runs.map((r) => r.waves)),
    primerDatoMs: median(runs.map((r) => r.firstData)),
    ultimaRespuestaMs: median(runs.map((r) => r.lastResponse)),
    peticiones: last.calls.length,
    repetidas: duplicates(last.calls),
    lineaDeTiempo: last.calls.map(
      (c, i) => `${String(depth[i])} ${c.start}-${c.end} ms ${c.method} ${c.url}`,
    ),
  };
  results[name] = summary;
  console.log(`\n== ${name} ==\n${JSON.stringify(summary, null, 2)}`);
}

test.afterAll(() => {
  if (process.env.PERF_OUT) writeFileSync(process.env.PERF_OUT, JSON.stringify(results, null, 2));
});

test.beforeEach(async ({ context }) => {
  // Lo que deja el servidor junto a la cookie de sesión. Antes del cambio no se leía.
  await context.addCookies([
    { name: 'ascension_session', value: '1', domain: 'localhost', path: '/' },
  ]);
});

test('panel del atleta', async ({ page }) => {
  await fallbackApi(page);
  await setupAuthMocks(page);
  await measure('dashboard', page, '/dashboard', (p) => p.getByText(/Te faltan\s*3,2 kg/).first());
});

test('nutrición', async ({ page }) => {
  await fallbackApi(page);
  await setupAuthMocks(page);
  await measure('nutrition', page, '/nutrition', (p) => p.getByText('Desayuno').first());
});

test('ficha del atleta (entrenador)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fallbackApi(page);
  await setupAuthMocks(page);
  const client = {
    linkId: 'l1',
    client: { name: 'Ana García', email: 'ana@example.com', picture: null },
    since: '2026-11-01T10:00:00Z',
    setup: null,
    followup: null,
    permissions: {
      training: true,
      nutrition: true,
      body: true,
      editTraining: true,
      editNutrition: true,
    },
  };
  await page.route('**/api/coach/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/coach/', '');
    if (path === 'profile') return route.fulfill({ json: { coach: true } });
    if (path === 'settings') return route.fulfill({ json: coachSettings });
    if (path === 'clients') return route.fulfill({ json: [client] });
    if (path === 'clients/l1') return route.fulfill({ json: client });
    if (path.endsWith('/powerlifting'))
      return route.fulfill({ json: { profile: { enabled: false } } });
    if (path.endsWith('/checkin-template'))
      return route.fulfill({ json: { questions: [], custom: false } });
    return route.fulfill({ json: [] });
  });
  await measure('ficha-entrenador', page, '/entrenador/atletas/l1', (p) =>
    p.getByText('Ana García').first(),
  );
});

test('portada sin sesión: refresh y /version', async ({ page, context }) => {
  await context.clearCookies();
  await fallbackApi(page);
  let refresh = 0;
  await page.route('**/api/auth/refresh**', (route) => {
    refresh++;
    return route.fulfill({ status: 401, json: { error: 'Refresh token is missing' } });
  });
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await page.goto('/entrenadores');
  await page.waitForLoadState('networkidle');
  results['portada-sin-sesion'] = { refreshEnDosVisitas: refresh };
  console.log(`\n== portada sin sesión ==\nrefresh en 2 visitas: ${refresh}`);
});

test('/version al volver a la pestaña', async ({ page }) => {
  await fallbackApi(page);
  await setupAuthMocks(page);
  let version = 0;
  await page.route('**/api/version**', (route) => {
    version++;
    return route.fulfill({ json: { version: '1' } });
  });
  await page.goto('/dashboard');
  await expect(page.getByText(/Te faltan\s*3,2 kg/).first()).toBeVisible();
  const atStart = version;
  for (let i = 0; i < 5; i++) {
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForTimeout(200);
  }
  results['version'] = { alArrancar: atStart, tras5Vueltas: version - atStart };
  console.log(`\n== /version ==\nal arrancar: ${atStart}; tras 5 vueltas: ${version - atStart}`);
});
