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

test('the switch links the coaches landing and back', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Empieza a progresar');
  const forWhom = page.getByRole('navigation', { name: 'Para quién' });
  await forWhom.getByRole('link', { name: 'Entrenadores' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Empieza a dirigir');
  await expect(page).toHaveURL(/\/entrenadores$/);
  await expect(page.getByRole('heading', { name: /Tu semana/i })).toBeVisible();
  await forWhom.getByRole('link', { name: 'Atletas' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Empieza a progresar');
  await expect(page).not.toHaveURL(/entrenadores/);
});

test('the old ?para=entrenadores address still opens the coaches landing', async ({ page }) => {
  await page.goto('/?para=entrenadores');
  await expect(page).toHaveURL(/\/entrenadores$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Empieza a dirigir');
});

test('the athletes landing opens the live demo in a phone on demand', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const demo = page.locator('#pruebalo');
  await demo.scrollIntoViewIfNeeded();
  await expect(demo.locator('.landing-live__frame')).toHaveCount(0);
  const start = demo.getByRole('button', { name: 'Usar la demo aquí' });
  // Centred, away from the floating arrow in the bottom corner.
  await start.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await start.click();
  await expect(demo.locator('.landing-live__frame')).toBeVisible();
});

test('the arrow walks the page a section at a time and then takes you back up', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // The sections below the hero load apart.
  await expect(page.locator('#pruebalo')).toBeAttached();
  const landing = page.locator('.landing');
  const arrow = page.locator('.p-down');
  await expect(arrow).toHaveAttribute('aria-label', 'Ver más');
  await arrow.click();
  await expect.poll(() => landing.evaluate((el) => el.scrollTop)).toBeGreaterThan(600);
  await expect(arrow).toHaveAttribute('aria-label', 'Siguiente sección');
  for (let i = 0; i < 12 && (await arrow.getAttribute('aria-label')) !== 'Volver arriba'; i++) {
    await arrow.click();
    await page.waitForTimeout(900);
  }
  await expect(arrow).toHaveAttribute('aria-label', 'Volver arriba');
  const { top, max } = await landing.evaluate((el) => ({
    top: el.scrollTop,
    max: el.scrollHeight - el.clientHeight,
  }));
  expect(max - top).toBeLessThan(4);
  await arrow.click();
  await expect.poll(() => landing.evaluate((el) => el.scrollTop)).toBe(0);
  await expect(arrow).toHaveAttribute('aria-label', 'Ver más');
});

test('scrolling down by hand turns the arrow into a way back up', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // The sections below the hero load apart.
  await expect(page.locator('#pruebalo')).toBeAttached();
  await page.mouse.move(720, 500);
  await page.mouse.wheel(0, 2400);
  await expect
    .poll(() => page.locator('.landing').evaluate((el) => el.scrollTop))
    .toBeGreaterThan(1000);
  await expect(page.locator('.p-down')).toHaveAttribute('aria-label', 'Volver arriba');
});
