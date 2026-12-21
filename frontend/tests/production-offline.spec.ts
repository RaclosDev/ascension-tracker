import { test, expect } from '@playwright/test';
import { setupAuthMocks } from './helpers/auth';

// Runs against the production build (playwright.production.config.ts), with its service worker.

async function signedOut(page: import('@playwright/test').Page) {
  await page.route('**/api/auth/config**', (r) =>
    r.fulfill({ json: { googleClientId: 'ci-mock-id' } }),
  );
  await page.route('**/api/auth/refresh**', (r) => r.fulfill({ status: 401, body: '' }));
  await page.route('https://accounts.google.com/gsi/client**', (r) =>
    r.fulfill({ contentType: 'text/javascript', body: '' }),
  );
}

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the landings arrive written; the app addresses get the shell', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('h1')).toBeVisible();
    expect((await page.locator('body').innerText()).split(/\s+/).length).toBeGreaterThan(30);
    await page.goto('/entrenadores');
    await expect(page.locator('h1')).toBeVisible();
    await page.goto('/login');
    // Only the start-up logo, never the landing.
    await expect(page.locator('#root')).toHaveText('Ascension.');
  });
});

test.describe('installed app', () => {
  test.use({ serviceWorkers: 'allow' });

  test('opens without a connection after a first visit', async ({ page, context }) => {
    await signedOut(page);
    await page.goto('/login');
    await expect(page.locator('#root')).toContainText('Continuar con Google', { timeout: 20000 });
    // The worker installs (precache filled) before it takes control of the page.
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      while (!navigator.serviceWorker.controller) await new Promise((r) => setTimeout(r, 100));
    });
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('#root')).toContainText('Continuar con Google');
    await page.goto('/');
    await expect(page.locator('h1').first()).toBeVisible();
  });

  test('signed in, the shell and the screens come from the precache', async ({ page, context }) => {
    await setupAuthMocks(page);
    await page.goto('/workout');
    await expect(page.locator('.app-root')).toBeVisible({ timeout: 20000 });
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      while (!navigator.serviceWorker.controller) await new Promise((r) => setTimeout(r, 100));
    });
    await context.setOffline(true);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    for (const path of ['/dashboard', '/workout', '/nutrition', '/utilities']) {
      await page.goto(path);
      await expect(page.locator('.app-root')).toBeVisible();
      await expect(page.getByText(/Algo salió mal|Nueva versión disponible/)).toHaveCount(0);
    }
    expect(errors).toEqual([]);
  });
});
