import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

/**
 * Línea de tiempo de peticiones en móvil lento sobre el build de producción.
 *
 *   npm run build
 *   npx playwright test -c tests/perf/playwright.perf.config.ts
 *
 * PERF_DIST elige otra carpeta de build (por ejemplo, la de antes de un cambio) y PERF_OUT el JSON
 * de resultados. No entra en `npm run test:e2e`: el patrón `*.perf.ts` no es el de la suite.
 */
const dist = process.env.PERF_DIST ?? 'dist';
const port = Number(process.env.PERF_PORT ?? 4183);

export default defineConfig({
  testDir: '.',
  testMatch: '*.perf.ts',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  timeout: 120_000,
  use: {
    ...devices['Desktop Chrome'],
    baseURL: `http://localhost:${port}`,
    viewport: { width: 390, height: 844 },
    serviceWorkers: 'block',
  },
  webServer: {
    command: `npx vite preview --outDir ${dist} --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
    // `dist` y las rutas relativas de PERF_DIST son desde la carpeta del frontend.
    cwd: fileURLToPath(new URL('../..', import.meta.url)),
  },
});
