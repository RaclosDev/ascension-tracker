import { defineConfig, devices } from '@playwright/test';

/**
 * Móvil lento sobre el build de producción (punto 31 de la auditoría de rendimiento): la CI falla si
 * el LCP de / y /login o el JS que bajan se pasan de presupuesto. Ver tests/mobile-slow.spec.ts.
 * Construye antes con `VITE_VITALS_SAMPLE_RATE=1 npm run build` (así cuenta también la medición).
 */
export default defineConfig({
  testDir: './tests',
  testMatch: 'mobile-slow.spec.ts',
  forbidOnly: !!process.env.CI,
  // Una repetición para un runner con un mal momento; dos fallos seguidos ya son una regresión.
  retries: process.env.CI ? 1 : 0,
  // Una página cada vez: con el freno de CPU, dos en paralelo se estorbarían y medirían de más.
  workers: 1,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    ...devices['Pixel 5'],
    viewport: { width: 390, height: 844 },
    baseURL: 'http://localhost:4174',
    // Sin service worker: se mide la primera visita, como en la auditoría.
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'mobile-slow', use: { browserName: 'chromium' } }],
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4174 --strictPort',
    url: 'http://localhost:4174',
    reuseExistingServer: false,
  },
});
