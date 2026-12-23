import { expect, test, type Page } from '@playwright/test';

// One door for signing in and signing up, opened on top of the landing.
async function signedOut(page: Page) {
  await page.route('**/api/auth/config**', (r) =>
    r.fulfill({ status: 200, json: { googleClientId: 'ci-mock-id' } }),
  );
  await page.route('**/api/auth/refresh', (r) => r.fulfill({ status: 401, body: '' }));
  await page.route('https://accounts.google.com/gsi/client**', (r) =>
    r.fulfill({ contentType: 'text/javascript', body: '' }),
  );
}

test.beforeEach(async ({ page }) => signedOut(page));

test('«Entrar» opens the access over the landing, and Esc closes it back', async ({ page }) => {
  await page.goto('/');
  const landingTitle = page.getByRole('heading', { level: 1 });
  await expect(landingTitle).toBeVisible({ timeout: 15000 });

  await page.getByRole('link', { name: 'Entrar', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Entra en Ascension' });
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
  // The landing stays mounted underneath, with its H1 the only one.
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  await expect(dialog.getByText('Si es tu primera vez, se crea tu cuenta.')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/:\d+\/$/);
  await expect(page.getByRole('link', { name: 'Entrar', exact: true })).toBeFocused();
});

test('«Crear mi cuenta» opens the same door as /registro', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Crear mi cuenta' }).first().click();
  await expect(page).toHaveURL(/\/registro$/);
  await expect(page.getByRole('dialog', { name: 'Crea tu cuenta' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('dialog')).toBeHidden();
});

test('/login opened directly is a page of its own', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { level: 1, name: 'Entra en Ascension' })).toBeVisible({
    timeout: 15000,
  });
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('«Continuar» starts the account when the email and password are not recognised', async ({
  page,
}) => {
  const calls: string[] = [];
  await page.route('**/api/auth/password/login', (r) => {
    calls.push('login');
    return r.fulfill({ status: 401, json: { error: 'Email o contraseña incorrectos.' } });
  });
  await page.route('**/api/auth/password/register', (r) => {
    calls.push('register');
    return r.fulfill({ status: 202, json: { message: 'Te hemos enviado un correo.' } });
  });
  await page.goto('/login');
  await page.getByRole('textbox', { name: 'Email' }).fill('nueva@example.com');
  await page.getByLabel('Contraseña', { exact: true }).fill('una-frase-larga');
  await page.getByRole('button', { name: 'Continuar' }).click();

  await expect(page.getByRole('status')).toContainText('Revisa tu correo');
  await expect(page.getByRole('status')).toContainText('nueva@example.com');
  expect(calls).toEqual(['login', 'register']);
});

test('signed out, any app address goes to the landing', async ({ page }) => {
  await page.goto('/nutrition');
  await expect(page).toHaveURL(/:\d+\/$/);
  await expect(page.getByRole('link', { name: 'Entrar', exact: true })).toBeVisible({
    timeout: 15000,
  });
});

test('signed out, an address that is nowhere says so and leads home', async ({ page }) => {
  await page.goto('/no-existe');
  await expect(page.getByRole('heading', { name: 'Esta página no existe' })).toBeVisible({
    timeout: 15000,
  });
  await page.getByRole('link', { name: 'Ir al inicio' }).click();
  await expect(page).toHaveURL(/:\d+\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Deja de adivinar');
});
