import { test, expect } from '@playwright/test';
import { FAKE_JWT, setupAuthMocks } from './helpers/auth';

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
    // Each screen with something only it draws: the frame alone is there even when its code is not.
    const screens = {
      '/dashboard': 'Inicio',
      '/workout': 'Entreno',
      '/nutrition': 'Nutrición',
      '/tracking': 'Seguimiento',
      '/utilities': 'Utilidades',
      '/settings': 'Ajustes',
    };
    for (const [path, title] of Object.entries(screens)) {
      await page.goto(path);
      await expect(page.locator('.main-content h1').first()).toHaveText(title);
      await expect(
        page.getByText(/Algo salió mal|Nueva versión disponible|Esta pantalla necesita conexión/),
      ).toHaveCount(0);
    }
    expect(errors).toEqual([]);
  });

  test('a workout finished without a connection is kept and sent when it returns', async ({
    page,
    context,
  }) => {
    await setupAuthMocks(page);
    const sent: Record<string, unknown>[] = [];
    // The mocks answer even with the network cut: the test has to say when there is none.
    let online = true;
    await page.route('**/api/workouts', async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      if (!online) return route.abort('internetdisconnected');
      sent.push(route.request().postDataJSON() as Record<string, unknown>);
      await route.fulfill({ json: { ...sent[0], id: 'w1', version: 0 } });
    });
    await page.goto('/workout');
    await expect(page.locator('.app-root')).toBeVisible({ timeout: 20000 });
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      while (!navigator.serviceWorker.controller) await new Promise((r) => setTimeout(r, 100));
      // First visit: the catalogue has to be kept all the same, or the workout could not be finished.
      while (!(await caches.match('/exercises.json'))) await new Promise((r) => setTimeout(r, 100));
      // A session halfway through, as the app keeps it on the device.
      const state = {
        active: {
          name: 'Torso',
          clientSessionId: 'e2e-session',
          startedAt: Date.now() - 1_800_000,
          exercises: [
            {
              id: 'row',
              exerciseId: 'bench',
              notes: '',
              sets: [{ id: 's1', type: 'normal', weight: '80', reps: '5', completed: true }],
            },
          ],
        },
      };
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open('keyval-store');
        open.onupgradeneeded = () => open.result.createObjectStore('keyval');
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      await new Promise((resolve) => {
        const write = db.transaction('keyval', 'readwrite');
        write
          .objectStore('keyval')
          .put(
            JSON.stringify({ state, version: 1 }),
            `ascension-workout-account:${encodeURIComponent('test@example.com')}`,
          );
        write.oncomplete = resolve;
      });
      db.close();
    });
    await page.unroute('**/api/auth/refresh**');
    await page.route('**/api/auth/refresh**', (route) => route.abort());
    online = false;
    await context.setOffline(true);
    await page.goto('/workout');
    await page.getByRole('button', { name: 'Continuar entreno' }).click({ timeout: 20000 });
    await page.getByRole('button', { name: 'Terminar entrenamiento' }).click();
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    const waiting = page.getByRole('list', { name: 'Entrenos pendientes de enviar' });
    await expect(waiting).toContainText('Torso');
    // Closing the app does not lose it.
    await page.goto('/workout');
    await expect(waiting).toContainText('Torso', { timeout: 20000 });
    expect(sent).toHaveLength(0);

    await page.unroute('**/api/auth/refresh**');
    await page.route('**/api/auth/refresh**', (route) =>
      route.fulfill({ json: { token: FAKE_JWT } }),
    );
    online = true;
    await context.setOffline(false);
    await expect(waiting).toHaveCount(0, { timeout: 20000 });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ name: 'Torso', clientSessionId: 'e2e-session' });
  });

  test('with a hanging network it opens in seconds, though the phone says it is online', async ({
    page,
  }) => {
    await setupAuthMocks(page);
    await page.goto('/workout');
    await expect(page.locator('.main-content h1').first()).toHaveText('Entreno', {
      timeout: 20000,
    });
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      while (!navigator.serviceWorker.controller) await new Promise((r) => setTimeout(r, 100));
    });
    await page.unrouteAll();
    // Neither an answer nor an error: what bad coverage does.
    await page.route('**/api/**', () => {});
    const start = Date.now();
    await page.goto('/workout');
    await expect(page.locator('.main-content h1').first()).toHaveText('Entreno');
    expect(await page.evaluate(() => navigator.onLine)).toBe(true);
    expect(Date.now() - start).toBeLessThan(5000);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });
});
