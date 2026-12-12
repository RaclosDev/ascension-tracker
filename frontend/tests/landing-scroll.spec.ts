import { test, expect } from '@playwright/test';

// body keeps overflow: hidden for the app shell, so the landing must scroll inside its own container.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test.beforeEach(async ({ page }) => {
  // CI builds without VITE_GOOGLE_CLIENT_ID, so the app asks the backend for it.
  await page.route('**/api/auth/config**', (r) =>
    r.fulfill({ status: 200, json: { googleClientId: 'ci-mock-id' } }),
  );
  await page.route('**/api/auth/refresh', (r) => r.fulfill({ status: 401, body: '' }));
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15000 });
});

test('landing scrolls on a phone', async ({ page }) => {
  const landing = page.locator('.landing');
  await page.mouse.move(195, 500);
  await page.mouse.wheel(0, 1200);
  await expect.poll(() => landing.evaluate((el) => el.scrollTop)).toBeGreaterThan(500);
});

test('the switch shows the coaches landing and keeps it in the address', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Empieza a progresar');
  await page
    .getByRole('group', { name: 'Para quién' })
    .getByRole('button', { name: 'Entrenadores' })
    .click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Empieza a dirigir');
  await expect(page).toHaveURL(/para=entrenadores/);
  await expect(page.getByRole('heading', { name: /Tu semana/i })).toBeVisible();
  await page
    .getByRole('group', { name: 'Para quién' })
    .getByRole('button', { name: 'Atletas' })
    .click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Empieza a progresar');
  await expect(page).not.toHaveURL(/para=entrenadores/);
});

test('the athletes landing keeps the live demo in a phone', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.locator('#pruebalo').scrollIntoViewIfNeeded();
  await expect(page.locator('#pruebalo .landing-live__frame')).toBeVisible();
});
